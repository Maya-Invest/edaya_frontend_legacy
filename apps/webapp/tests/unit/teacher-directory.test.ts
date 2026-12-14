import type { Teacher } from '$lib/types/school';
import type { TeacherDirectory } from '../../src/routes/(app)/school/teachers/application/directory';
import type { TeacherPort } from '../../src/routes/(app)/school/teachers/application/teachers';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';

const { TeachersPageState } = await import('../../src/routes/(app)/school/teachers/teachers-page.svelte');

const teacher = (id: string): Teacher => ({
	id, name: 'Nina Sow', firstName: 'Nina', lastName: 'Sow', initials: 'NS', photoUrl: null, subjectId: null,
	isActive: true, email: '', phone: '', identifier: null,
});
const draft = { firstName: ' Nina ', lastName: 'Sow', email: ' nina@edaya.test ', sendAccountInvitation: true, successMessage: 'Saved' };

function directory(overrides: Partial<TeacherDirectory> = {}, commands: Partial<TeacherPort> = {}) {
	const url = new URL('https://example.test/school/teachers?q=Sow');
	const effects: string[] = [];
	let actor = 'first';
	const port = fakePort<TeacherDirectory>({
		directoryQueries: true, navigate: href => effects.push(href),
		identity: () => actor, scope: () => ({ schoolId: 'one', academicYearId: 'fall' }),
		commands: fakePort<TeacherPort>({
			schoolId: () => 'one', creation: () => ({ id: 'new', requestId: 'new' }), identity: () => ({}),
			mutate: options => executeMutation(options, { success: text => effects.push(text), error: text => effects.push(text), translate: key => key, bump: key => effects.push(key) }),
			...commands,
		}),
		...overrides,
	});
	const state = new TeachersPageState(() => url, port);
	return { state, effects, switchActor: () => { actor = 'second'; } };
}

test('a pending registration is submitted once and only a confirmed teacher receives an invitation', async () => {
	const request = deferred<unknown>();
	const calls: unknown[] = [];
	const { state, effects } = directory({}, {
		register: async (input) => { calls.push(input); return request.promise; },
		invite: async (input) => { calls.push(input); },
	});
	const first = state.createTeacher(draft);
	expect(state.visibleTeachers.map(row => row.name)).toEqual(['Nina Sow']);
	const second = state.createTeacher({ ...draft });
	expect(calls).toHaveLength(1);
	expect(calls[0]).toMatchObject({ schoolId: 'one', id: 'new', requestId: 'new', firstName: 'Nina', lastName: 'Sow', email: 'nina@edaya.test', phone: null });
	request.resolve(teacher('new'));
	expect(await Promise.all([first, second])).toEqual(['new', 'new']);
	expect(calls[1]).toEqual({ kind: 'teacher', targetId: 'new', contactValue: 'nina@edaya.test' });
	expect(calls).toHaveLength(2);
	expect(effects).toEqual(['teachers', 'Saved']);
	expect(state.totalTeachers).toBe(1);
	state.dispose();
});

test('rejection rolls back the roster and allows a retry with no email', async () => {
	let fails = true;
	const { state, effects } = directory({}, { register: async () => {
		if (fails) throw new Error('offline');
		return teacher('new');
	} });
	expect(await state.createTeacher(draft)).toBeNull();
	expect(state.visibleTeachers).toEqual([]);
	expect(state.totalTeachers).toBe(0);
	fails = false;
	expect(await state.createTeacher({ ...draft, email: ' ' })).toBe('new');
	expect(effects).toEqual(['offline', 'teachers', 'Saved']);
	state.dispose();
});

test('a change of actor suppresses registration feedback and follow-up requests', async () => {
	const request = deferred<unknown>();
	const { state, switchActor, effects } = directory({}, { register: () => request.promise });
	const save = state.createTeacher(draft);
	switchActor();
	request.resolve(teacher('new'));
	expect(await save).toBeNull();
	expect(effects).toEqual([]);
	state.dispose();
});

test('a directory page deduplicates rows and ignores a stale response with new assignment counts', async () => {
	const pending = deferred<Awaited<ReturnType<TeacherDirectory['page']>>>();
	const queries: unknown[] = [];
	const { state, switchActor } = directory({ page: async (input) => {
		queries.push(input);
		if (queries.length === 3) return pending.promise;
		return { teachers: queries.length === 1 ? [teacher('a')] : [teacher('a'), teacher('b')], result: { total: 2, assignmentCounts: { a: 1 } } };
	} });
	await state.loadFirstPage();
	await state.loadMore();
	expect(queries[1]).toMatchObject({ offset: 1, q: 'Sow' });
	expect(state.visibleTeachers.map(row => row.id)).toEqual(['a', 'b']);
	const read = state.refreshList();
	switchActor();
	pending.resolve({ teachers: [teacher('late')], result: { total: 1, assignmentCounts: { a: 42 } } });
	await read;
	expect(state.findTeacher('late')).toBeUndefined();
	expect(state.assignmentCount('a')).toBe(1);
	expect(state.listLoading).toBe(false);
	state.dispose();
});

test('disposal cancels the alternate roster and prevents late detail reads from updating the list', async () => {
	let signal: AbortSignal | undefined;
	const request = deferred<Awaited<ReturnType<TeacherDirectory['legacyPage']>>>();
	const { state } = directory({
		directoryQueries: false, legacyPage: async (value) => { signal = value; return request.promise; },
		detail: async id => teacher(id),
	});
	const load = state.loadFirstPage();
	const read = state.ensureSelectedTeacher('other');
	state.dispose();
	expect(signal?.aborted).toBe(true);
	request.resolve({ teachers: [teacher('a')], assignments: [], totalTeachers: 1 });
	await load;
	expect(await read).toBe(false);
	expect(state.teachers).toEqual([]);
});


test('a superseded background roster refresh settles quietly while the new roster wins', async () => {
	const request = deferred<Awaited<ReturnType<TeacherDirectory['page']>>>();
	let reads = 0;
	const { state } = directory({ page: async () => {
		if (++reads === 1) return request.promise;
		return { teachers: [teacher('current')], result: { total: 1, assignmentCounts: {} } };
	} });
	const pending = state.refreshList();
	await state.loadFirstPage();
	request.reject(new DOMException('Replaced', 'AbortError'));
	await pending;
	expect(state.visibleTeachers.map(row => row.id)).toEqual(['current']);
	expect(state.listLoading).toBe(false);
	state.dispose();
});

test('an abort from the current roster request is still reported to its caller', async () => {
	const failure = new DOMException('Not superseded', 'AbortError');
	const { state } = directory({ page: async () => { throw failure; } });
	await expect(state.refreshList()).rejects.toBe(failure);
	state.dispose();
});
