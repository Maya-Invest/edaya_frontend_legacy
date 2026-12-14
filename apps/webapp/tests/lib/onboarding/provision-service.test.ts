import type { ProvisionPort } from '$lib/application/provision';
import { createProvisionService } from '$lib/application/provision';
import { buildProvisionPayload } from '$lib/onboarding/provision-payload';
import { deferred, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { createDatasetDraft } from './dataset-fixture';

test('concurrent provisioning sends one intent, records submission before I/O and preserves identity on retry', async () => {
	const clock = testClock();
	const draft = createDatasetDraft();
	const payload = buildProvisionPayload(draft);
	const attempt = { schoolId: clock.id(), requestId: clock.id(), committed: false, bootstrapReady: false, fingerprint: 'same' };
	type Result = Awaited<ReturnType<ProvisionPort['provision']>>;
	const pending = deferred<Result>();
	const events: string[] = [];
	const submit = createProvisionService({
		submitted: (id, value) => events.push(id + (value.submitted ? '-submitted' : '')),
		committed: (id, school) => events.push(id + school),
		provision: async (request) => {
			events.push(request.requestId);
			return pending.promise;
		},
	});
	const first = submit('user', attempt, payload);
	expect(submit('user', attempt, payload)).toBe(first);
	expect(events).toEqual(['user-submitted', attempt.requestId]);
	pending.reject(new Error('disconnect'));
	await expect(first).rejects.toThrow('disconnect');
	await expect(submit('user', attempt, payload)).rejects.toThrow('disconnect');
	expect(events).toEqual(['user-submitted', attempt.requestId, 'user-submitted', attempt.requestId]);
});
