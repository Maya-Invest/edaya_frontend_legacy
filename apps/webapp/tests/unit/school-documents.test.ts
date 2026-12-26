import type { DocumentActions } from '../../src/lib/application/document-issuance';
import type { SchoolSettingsPort } from '../../src/routes/(app)/configuration/school/application/settings';
import type { StudentDocumentPort } from '../../src/routes/(app)/school/students/application/documents';
import type { StudentDetailHost } from '../../src/routes/(app)/school/students/lib/student-detail-host';
import type { AnnualReportCardState } from '../../src/routes/(app)/school/students/[[id]]/annual-report-card-state.svelte';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, mock, test } from 'bun:test';
import { schoolSettings } from '../../src/routes/(app)/configuration/school/application/settings';
import { studentDocuments } from '../../src/routes/(app)/school/students/application/documents';

const { SchoolPageState } = await import('../../src/routes/(app)/configuration/school/school-page.svelte');
const { StudentDocumentsTabState } = await import('../../src/routes/(app)/school/students/[[id]]/(tabs)/documents/student-documents-tab.svelte');
const file = new File(['stamp'], 'stamp.png', { type: 'image/png' });
const purpose = 'school.stamp' as const;
const versions = { isStale: () => false, hasLoaded: () => false, markLoaded() {} };

function settings(overrides: Partial<SchoolSettingsPort> = {}) {
	const url = 'https://school.test/upload';
	const intent = mock(async () => ({ attachmentId: 'stamp', storageKey: 'slot', uploadUrl: url }));
	const persist = mock(() => {});
	const complete = mock(async () => ({}));
	const put = mock(async () => {});
	const service = schoolSettings(fakePort<SchoolSettingsPort>({
		identity: () => 'staff:school',
		schoolId: () => 'school',
		asset: async request => request(),
		stored: () => 'previous',
		intent, persist, complete, put,
		...overrides,
	}));
	return { state: new SchoolPageState({ ...service, versions }), intent, persist, complete, put, url };
}

test('the school stamp retains its attachment identity across intent, transfer and completion', async () => {
	const { state, intent, persist, complete, put, url } = settings();
	expect(await state.performUploadSchoolIssuanceAsset({ purpose, file })).toBe(true);
	expect(intent).toHaveBeenCalledWith({ purpose, attachmentId: 'previous', fileName: 'stamp.png', mimeType: 'image/png', sizeBytes: 5 });
	expect(persist).toHaveBeenCalledWith('edaya.school-issuance-asset.school.stamp', 'stamp');
	expect(put).toHaveBeenCalledWith(url, { 'Content-Type': 'image/png' }, file);
	expect(complete).toHaveBeenCalledWith({
		id: 'stamp', schoolId: 'school', ownerId: 'school', ownerKind: 'school', status: 'ready',
		storageKey: 'slot', fileName: 'stamp.png', purpose, mimeType: 'image/png', sizeBytes: 5,
	});
	state.dispose();
});

test('unsupported and oversized images fail before upload, and failed transfers never complete', async () => {
	const { state, intent, complete } = settings({ put: async () => { throw new Error('transfer failed'); } });
	await expect(state.performUploadSchoolIssuanceAsset({ purpose, file: new File([], 'invalid.pdf') })).rejects.toThrow('Unsupported');
	const large = new File([new Uint8Array(1048577)], file.name, { type: file.type });
	await expect(state.performUploadSchoolIssuanceAsset({ purpose, file: large })).rejects.toThrow('1 MiB');
	expect(intent).not.toHaveBeenCalled();
	await expect(state.performUploadSchoolIssuanceAsset({ purpose, file })).rejects.toThrow('transfer failed');
	expect(complete).not.toHaveBeenCalled();
	state.dispose();
});

test('leaving school settings while uploading prevents completion under another actor', async () => {
	const held = deferred<void>();
	const started = deferred<void>();
	const { state, complete } = settings({ put: () => { started.resolve(); return held.promise; } });
	const upload = state.performUploadSchoolIssuanceAsset({ purpose, file });
	await started.promise;
	state.dispose();
	held.resolve();
	expect(await upload).toBe(false);
	expect(complete).not.toHaveBeenCalled();
});

test('student documents use the current enrollment and separate withdrawal, invoice and report sources', () => {
	let yearId = 'year';
	const service = studentDocuments(fakePort<StudentDocumentPort>({
		identity: () => yearId,
		context: () => ({ schoolId: 'school', yearId }),
		allowed: permission => permission === 'PAYMENT_READ',
	}), { issue: async () => null, retry: async () => null, cancel: async () => false, download: async () => false });
	const annual = fakePort<AnnualReportCardState>({ clear() {} });
	const state = new StudentDocumentsTabState(() => fakePort<StudentDetailHost>({ findStudent: () => undefined }), annual, { ...service, versions });
	const studentId = 'student';
	const enrollment = { className: '6e A', classGroupId: 'class', enrolledAt: '2026-09-01', academicYearId: yearId };
	state.seed(studentId, { currency: 'XOF', enrollments: [
		{ ...enrollment, id: 'older', status: 'active', academicYearId: 'previous' },
		{ ...enrollment, id: 'active', status: 'active' },
		{ ...enrollment, id: 'closed', status: 'closed', endReason: 'withdrawn' },
	] });
	expect(state.resolveSourceId(studentId, 'schooling-certificate.v1')).toBe('active');
	expect(state.resolveSourceId(studentId, 'withdrawal-certificate.v1')).toBe('closed');
	expect(state.resolveSourceId(studentId, 'invoice.v1')).toBe('sya:school:student:year:XOF');
	expect(state.resolveSourceId(studentId, 'annual-report-card.v1')).toBeNull();
	expect(state.canIssue(studentId, 'invoice.v1')).toBe(true);
	expect(state.canIssue(studentId, 'report-card.v1')).toBe(false);
	yearId = 'next';
	expect(state.resolveSourceId(studentId, 'schooling-certificate.v1')).toBeNull();
	expect(state.currencyFor(studentId)).toBe('');
	state.clear();
});

test('a missing enrollment grant suppresses the history request and aborted reads do not populate the student tab', async () => {
	const service = studentDocuments(fakePort<StudentDocumentPort>({
		context: () => ({ schoolId: 'school', yearId: 'year' }),
		allowed: () => false,
		issuances: async () => [],
		templates: async () => [],
		summary: async () => null,
	}), fakePort<DocumentActions>({}));
	const controller = new AbortController();
	expect(await service.load('student', undefined, controller.signal)).toMatchObject({ enrollments: [], currency: '' });
	const pending = service.load('student', undefined, controller.signal);
	controller.abort();
	await expect(pending).rejects.toThrow();
});

test('school section edits trim only submitted fields and keep explicit false and empty values', async () => {
	const sent: unknown[] = [];
	const service = schoolSettings(fakePort<SchoolSettingsPort>({
		identity: () => 'owner',
		save: async (id, patch) => { sent.push([id, patch]); throw new Error('rejected'); },
		commit: async options => options.request().catch(() => null),
	}));
	await service.save('school', { city: ' Dakar ', phone: ' ', country: undefined, enforceScheduleConflicts: false }, () => {
		throw new Error('A rejected patch must not update the view');
	});
	expect(sent).toEqual([['school', { city: 'Dakar', phone: '', enforceScheduleConflicts: false }]]);
	service.dispose();
});

test('finance lists assigned charges before the first payment, without creating a statement or reading a denied summary', async () => {
	const queries: unknown[] = [];
	let authorized = true;
	let scope = 'school';
	const zero = { currency: 'XOF', amount: 0 };
	const charges = [{ id: 'tuition', label: 'Tuition', status: 'pending', remainingObligation: 1000 }];
	const service = studentDocuments(fakePort<StudentDocumentPort>({
		identity: () => scope,
		context: () => ({ schoolId: scope, yearId: 'year' }),
		summary: async query => authorized ? { ...query, currency: 'XOF', available: zero, outstanding: { ...zero, amount: 1000 }, overdue: zero } : null,
		statement: async () => null,
		charges: async query => { queries.push(query); return charges; },
	}), fakePort<DocumentActions>({}));
	const read = () => service.finance('student', new AbortController().signal);
	expect(await read()).toMatchObject({ charges, statement: null });
	authorized = false;
	expect(await read()).toMatchObject({ summary: null, charges: null });
	authorized = true;
	const stale = read();
	scope = 'new-school';
	expect(await stale).toBeNull();
	expect(queries).toEqual([{ studentId: 'student', academicYearId: 'year', currency: 'XOF' }]);
});
