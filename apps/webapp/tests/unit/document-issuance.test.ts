import type { DocumentIssuance } from '../../src/lib/api/documents-types';
import type { DocumentPort } from '../../src/lib/application/document-issuance';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { expect, mock, test } from 'bun:test';
import { documentService } from '../../src/lib/application/document-issuance';

const draft = { templateKey: 'schooling-certificate.v1' as const, sourceId: 'enrollment', studentId: 'student' };
const copy: DocumentIssuance = {
	...draft, id: 'certificate', status: 'ready', locale: 'en', academicYearId: 'year', sourceType: 'enrollment',
	sourceVersion: '1', createdAt: '2026-12-13T12:00:00.000Z', familyDownload: true,
};
const grant = { issuanceId: copy.id, downloadUrl: 'https://school.test/certificate', fileName: 'certificate.pdf', expiresAt: '2026-12-13T12:10:00.000Z' };

function setup(overrides: Partial<DocumentPort> = {}) {
	const clock = testClock();
	const download = mock(async () => {});
	const invalidate = mock(() => {});
	const notify = mock(() => {});
	const request = mock(async () => copy);
	const service = documentService(fakePort<DocumentPort>({
		identity: () => 'school:year',
		year: () => 'year',
		locale: () => 'fr',
		nextId: clock.id,
		now: clock.now,
		sleep: async ms => clock.advance(ms),
		commit: async work => work(),
		decode: value => value as DocumentIssuance,
		request,
		notify,
		invalidate,
		grant: async () => grant,
		download,
		...overrides,
	}));
	return { service, request, download, invalidate, notify, clock };
}

test('document request retains the supplied id, omits UI options and honors explicit download opt-out', async () => {
	const { service, request, download } = setup();
	expect(await service.issue({ ...draft, requestId: 'same', successMessage: 'Sent', openWhenReady: false })).toEqual(copy);
	expect(request).toHaveBeenCalledWith({ ...draft, requestId: 'same', locale: 'fr', academicYearId: 'year' });
	expect(download).not.toHaveBeenCalled();
});

test('rendering is polled once immediately and every half-second until the certificate is ready', async () => {
	const read = mock(async () => copy);
	read.mockResolvedValueOnce({ ...copy, status: 'rendering' });
	const { service, download, invalidate, clock } = setup({ request: async () => ({ ...copy, status: 'requested' }), read });
	const start = clock.now();
	expect(await service.issue(draft)).toEqual(copy);
	expect(clock.now() - start).toBe(500);
	expect(read).toHaveBeenCalledTimes(2);
	expect(invalidate).toHaveBeenCalledTimes(1);
	expect(download).toHaveBeenCalledWith(grant);
});

test('a retry that is still rendering after 45 seconds reports progress without starting a second command', async () => {
	const rendering = { ...copy, status: 'rendering' as const };
	const retry = mock(async () => rendering);
	const { service, clock, download, notify, invalidate } = setup({ retry, read: async () => rendering });
	const start = clock.now();
	expect(await service.retry({ issuanceId: copy.id })).toEqual(rendering);
	expect(clock.now() - start).toBe(45000);
	expect(retry).toHaveBeenCalledTimes(1);
	expect(notify).toHaveBeenCalledWith(rendering);
	expect(invalidate).not.toHaveBeenCalled();
	expect(download).not.toHaveBeenCalled();
});

test('changing school while polling prevents both the next read and delivery', async () => {
	let scope = 'school';
	const read = mock(async () => ({ ...copy, status: 'rendering' as const }));
	const { service, download } = setup({
		identity: () => scope,
		request: async () => ({ ...copy, status: 'requested' }),
		read,
		sleep: async () => { scope = 'other'; },
	});
	expect(await service.issue(draft)).toBeNull();
	expect(read).toHaveBeenCalledTimes(1);
	expect(download).not.toHaveBeenCalled();
});

test('a late document grant cannot open a file after actor replacement', async () => {
	let actor = 'staff';
	const held = deferred<typeof grant>();
	const { service, download } = setup({ identity: () => actor, grant: () => held.promise });
	const pending = service.download({ id: copy.id });
	actor = 'replacement';
	held.resolve(grant);
	expect(await pending).toBe(false);
	expect(download).not.toHaveBeenCalled();
});

test('failed generation and rejected downloads give distinct feedback, voiding trims the reason', async () => {
	const failed = { ...copy, status: 'failed' as const, failureCode: 'NO_SOURCE' };
	const error = new Error('expired');
	const downloadError = mock(() => {});
	const cancel = mock(async () => copy);
	const { service, notify, download } = setup({ request: async () => failed, grant: async () => { throw error; }, cancel, downloadError });
	expect(await service.issue(draft)).toEqual(failed);
	expect(notify).toHaveBeenCalledWith(failed);
	expect(await service.download({ id: copy.id })).toBe(false);
	expect(downloadError).toHaveBeenCalledWith(error);
	expect(download).not.toHaveBeenCalled();
	expect(await service.cancel({ issuanceId: copy.id, reason: '  Duplicate ' })).toBe(true);
	expect(cancel).toHaveBeenCalledWith({ requestId: expect.any(String), issuanceId: copy.id, reason: 'Duplicate' });
});
