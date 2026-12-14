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

test('teacher edits preserve identity and clear blank contacts', async () => {
	const calls: unknown[] = [];
	const { state } = directory({}, {
		get: async id => ({ id, schoolId: 'one', isActive: true, firstName: 'Nina', lastName: 'Sow' }),
		map: raw => teacher(raw.id),
		update: async input => { calls.push(input); return true; },
	});
	expect(await state.updateProfile({ teacherId: 't', firstName: ' Nia ', lastName: ' Sow ', email: ' ' })).toBe(true);
	expect(calls).toEqual([{ teacherId: 't', firstName: 'Nia', lastName: 'Sow', email: null, phone: null }]);
	state.dispose();
});

test('teacher assignment changes use the selected year and delete by assignment identity', async () => {
	const calls: unknown[] = [];
	const record = async (input: unknown) => { calls.push(input); return true; };
	const { state, effects } = directory({}, { assign: record, unassign: record });
	const assignment = { id: 'a', teacherId: 't', academicYearId: 'year', kind: 'subject' as const, status: 'active' as const, classGroupId: 'c', subjectId: 'math' };
	expect(await state.saveAssignment({ assignment })).toBe(true);
	expect(await state.deleteAssignment({ id: 'a', teacherId: 't' })).toBe(true);
	expect(calls).toEqual([assignment, { teacherAssignmentId: 'a' }]);
	expect(effects).toEqual(['teachers', 'teachers']);
	state.dispose();
});

test('failed availability removal restores the rule and successful retry removes it', async () => {
	let rejected = true;
	const { state } = directory({}, {
		saveRule: async input => input,
		deleteRule: async () => {
			if (rejected) throw new Error('conflict');
			return true;
		},
	});
	const rule = { id: 'rule', teacherId: 't', academicYearId: 'year', recurrence: 'weekly' as const, isActive: true };
	expect(await state.saveUnavailability({ rule })).toBe(true);
	expect(await state.deleteUnavailability({ id: rule.id })).toBe(false);
	expect(state.teacherUnavailabilities).toEqual([rule]);
	rejected = false;
	expect(await state.deleteUnavailability({ id: rule.id })).toBe(true);
	expect(state.teacherUnavailabilities).toEqual([]);
	state.dispose();
});

test('evaluations requests the selected teacher and year and drops the previous tab data', async () => {
	const { TeacherEvaluationsTabState } = await import('../../src/routes/(app)/school/teachers/[[id]]/(tabs)/evaluations/teacher-evaluations-tab.svelte');
	const calls: unknown[] = [];
	const { state } = directory({
		year: () => 'fall', period: () => 'term',
		activeAssignments: async (id, year) => { calls.push([id, year]); return []; },
		assessments: async () => [],
	});
	const tab = new TeacherEvaluationsTabState(() => state);
	const result = await tab.query()(new URL('https://school.test/school/teachers/teacher/evaluations'));
	expect(result.status).toBe('ready');
	expect(calls).toEqual([['teacher', 'fall']]);
	expect(tab.slice?.teacherId).toBe('teacher');
	expect(tab.evaluationsFor('other')).toEqual([]);
	tab.clear();
	expect(tab.slice).toBeNull();
	state.dispose();
});

test('family-feedback requests the selected teacher and year and drops the previous tab data', async () => {
	const { TeacherFamilyFeedbackTabState } = await import('../../src/routes/(app)/school/teachers/[[id]]/(tabs)/family-feedback/teacher-family-feedback-tab.svelte');
	const calls: unknown[] = [];
	const { state } = directory({
		year: () => 'fall', period: () => 'term',
		targets: async (id, year) => { calls.push([id, year]); return []; },
	});
	const tab = new TeacherFamilyFeedbackTabState(() => state);
	const result = await tab.query()(new URL('https://school.test/school/teachers/teacher/family-feedback'));
	expect(result.status).toBe('ready');
	expect(calls).toEqual([['teacher', 'fall']]);
	expect(tab.slice?.teacherId).toBe('teacher');
	expect(tab.targetsFor('other')).toEqual([]);
	tab.clear();
	expect(tab.slice).toBeNull();
	state.dispose();
});

test('documents requests the selected teacher and year and drops the previous tab data', async () => {
	const { TeacherDocumentsTabState } = await import('../../src/routes/(app)/school/teachers/[[id]]/(tabs)/documents/teacher-documents-tab.svelte');
	const calls: unknown[] = [];
	const { state } = directory({
		year: () => 'fall', period: () => 'term',
		documents: fakePort<TeacherDirectory['documents']>({ list: async (id, year) => { calls.push([id, year]); return [[], []]; } }),
	});
	const tab = new TeacherDocumentsTabState(() => state);
	const result = await tab.query()(new URL('https://school.test/school/teachers/teacher/documents'));
	expect(result.status).toBe('ready');
	expect(calls).toEqual([['teacher', 'fall']]);
	expect(tab.slice?.teacherId).toBe('teacher');
	expect(tab.issuancesFor('other')).toEqual([]);
	tab.clear();
	expect(tab.slice).toBeNull();
	state.dispose();
});
