import type { components } from '$lib/api/schema';
import type { SchoolPorts } from '../../src/routes/(app)/school/administration/application/service';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { createSchoolAdministration } from '../../src/routes/(app)/school/administration/application/service';

const context = { schoolId: 'school', isOwner: false, active: true };
function setup(methods: Partial<ReturnType<SchoolPorts['forSchool']>>) {
	const school = fakePort<ReturnType<SchoolPorts['forSchool']>>(methods);
	return createSchoolAdministration({
		id: testClock().id,
		profiles: async () => { throw new Error('Unexpected profile request'); },
		forSchool: () => school,
		mutate: request => request(),
	});
}

test('a non-owner never requests transfer data', async () => {
	const service = setup({ schoolSupportContext: async () => context });
	expect(await service.load(undefined, 'ownership', 0, new AbortController().signal, 'school')).toEqual({ context });
});

test('a cancelled context check cannot launch support reads after a school switch', async () => {
	const controller = new AbortController();
	const service = setup({ schoolSupportContext: async () => context });
	const pending = service.load(undefined, 'support', 0, controller.signal, 'school');
	const reason = new Error('school changed');
	controller.abort(reason);
	await expect(pending).rejects.toBe(reason);
});

test('school writes retain the selected membership and propagate failures to the caller', async () => {
	const membership = fakePort<NonNullable<Parameters<SchoolPorts['forSchool']>[0]>>({});
	const failure = new Error('Permission revoked');
	const calls: string[] = [];
	const service = createSchoolAdministration({
		id: testClock().id,
		profiles: async () => { throw new Error('Unexpected profiles'); },
		forSchool: (selected) => {
			expect(selected).toBe(membership);
			return fakePort<ReturnType<SchoolPorts['forSchool']>>({
				createSchoolSupportCase: async () => {
					calls.push('submit');
					throw failure;
				},
			});
		},
		mutate: async (request) => {
			calls.push('coordinate');
			return request();
		},
	});
	await expect(service.save(membership, school => school.createSchoolSupportCase(fakePort({})))).rejects.toBe(failure);
	expect(calls).toEqual(['coordinate', 'submit']);
});

test('administration navigation preserves unrelated fields and ignores profiles received after teardown', async () => {
	const { SchoolAdministrationState } = await import('../../src/routes/(app)/school/administration/state.svelte');
	const visits: string[] = [];
	const url = new URL('https://school.test/support?offset=25&schoolId=a');
	const started = deferred<void>();
	const answer = deferred<Awaited<ReturnType<SchoolPorts['profiles']>>>();
	const state = new SchoolAdministrationState({
		...setup({}),
		profiles: () => {
			started.resolve();
			return answer.promise;
		},
	}, { url: () => url, navigate: href => visits.push(href), school: () => 'a' }, 'support');
	expect(state.offset).toBe(25);
	state.navigate({ offset: undefined, case: 'case-1' });
	expect(visits).toEqual(['/support?schoolId=a&case=case-1']);
	const pending = state.query(url);
	await started.promise;
	state.dispose();
	answer.resolve({ profiles: [{ kind: 'staff', actorId: 'actor', schoolId: 'a', schoolName: 'School A', schoolShortName: 'A' }] });
	await pending;
	expect(state.memberships).toEqual([]);
	expect(state.membership).toBeUndefined();
});

test('a mismatched school cannot launch a transfer list request', async () => {
	const service = setup({ schoolSupportContext: async () => ({ ...context, isOwner: true }) });
	await expect(service.load(undefined, 'ownership', 0, new AbortController().signal, 'other')).rejects.toThrow('School context changed');
});

test('a query parameter cannot turn school preferences into an ownership workflow', async () => {
	const { SchoolAdministrationState } = await import('../../src/routes/(app)/school/administration/state.svelte');
	const url = new URL('https://school.test/configuration/school-preferences?tab=ownership');
	const state = new SchoolAdministrationState(setup({
		schoolSupportContext: async () => ({ ...context, isOwner: true }),
		schoolPreferences: async () => ({
			revision: 2,
			preferences: { automaticInvitations: null, teacherCodes: null },
			effective: fakePort<components['schemas']['SchoolPreferencesResponse']['effective']>({ schoolId: 'school' }),
		}),
	}), { url: () => url, navigate: () => {}, school: () => 'school' }, 'preferences');
	await state.query(url);
	expect(state.preferences?.revision).toBe(2);
	state.edit('transfer');
	expect(state.editing).toBe('');
	state.dispose();
});

test('an owner can prefer push without offering SMS or changing locked channel membership', async () => {
	const { SchoolAdministrationState } = await import('../../src/routes/(app)/school/administration/state.svelte');
	const url = new URL('https://school.test/school/administration');
	type Preferences = components['schemas']['SchoolPreferencesResponse'];
	for (const saved of [undefined, true, false]) {
		const writes: Preferences['preferences']['notifications'][] = [];
		const current: Preferences = {
			revision: 2,
			preferences: {
				automaticInvitations: null,
				teacherCodes: null,
				notifications: saved === undefined ? undefined : {
					enabled: saved ? ['push', 'sms'] : ['push'],
					preferred: saved ? 'sms' : 'push',
				},
			},
			effective: fakePort<Preferences['effective']>({ schoolId: 'school', allowedChannels: ['push'] }),
		};
		const state = new SchoolAdministrationState(setup({
			schoolSupportContext: async () => ({ ...context, isOwner: true }),
			schoolPreferences: async () => current,
			updateSchoolPreferences: async (input) => {
				writes.push(input.preferences.notifications);
				return { ...current, revision: 3 };
			},
		}), { url: () => url, navigate: () => {}, school: () => 'school' }, 'preferences');
		await state.query(url);
		state.edit('notifications');
		expect(state.channels.enabled).not.toContain('sms');
		expect(state.channels.preferred).not.toBe('sms');
		state.channels.preferred = 'push';
		await state.save();
		expect(writes[0]?.preferred).toBe('push');
		expect(writes[0]?.enabled.includes('sms')).toBe(saved ?? true);
		state.dispose();
	}
});
