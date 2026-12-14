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
	expect(await service.load(undefined, 'ownership', 0, new AbortController().signal)).toEqual({ context });
});

test('a cancelled context check cannot launch support reads after a school switch', async () => {
	const controller = new AbortController();
	const service = setup({ schoolSupportContext: async () => context });
	const pending = service.load(undefined, 'support', 0, controller.signal);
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
	}, { url: () => url, navigate: href => visits.push(href), school: () => 'a' }, true);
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
