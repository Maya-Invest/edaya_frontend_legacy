import type { MutationOptions } from '$lib/api/mutations/execute-mutation';
import type { ClassNode, Evaluation } from '$lib/types/school';
import type { AssessmentSetup } from '../../src/routes/(app)/classes/[classId]/evaluations/application/directory';
import type { ClassCommands, ClassDirectory } from '../../src/routes/(app)/configuration/structure/classes/application/classes';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { assessmentSetup } from '../../src/routes/(app)/classes/[classId]/evaluations/application/assessment-setup';
import { subjectOfferings } from '../../src/routes/(app)/classes/[classId]/teaching/application/teaching';

const { ClassesPageState } = await import('../../src/routes/(app)/configuration/structure/classes/classes-page.svelte');
const group: ClassNode = { id: 'class', schoolId: 'school', academicYearId: 'year', gradeLevelId: 'level', name: '6A', level: '6', studentCount: 12, capacity: 30, attendanceMode: 'session', homeroomStaffId: 'staff' };

function effects() {
	const history: string[] = [];
	const record = (message: string) => { history.push(message); };
	const mutate = <T>(options: MutationOptions<T>) => executeMutation(options, { success: record, error: record, translate: key => key, bump: record });
	return { history, mutate };
}

function classes(writes: Partial<ClassCommands>, overrides: Partial<ClassDirectory> = {}) {
	const { history, mutate } = effects();
	const teacher = (id: string) => ({ id, classGroupId: group.id, academicYearId: 'year', status: 'active' as const, teacherId: id, kind: 'homeroom' as const });
	let identity = 'school';
	const directory = fakePort<ClassDirectory>({
		identity: () => identity,
		classes: [group],
		navigate: () => {},
		homeroom: async () => ({ teachersRaw: [], teacherAssignmentsRaw: [teacher('old')] }),
		writes: fakePort<ClassCommands>({
			mutate,
			nextId: () => 'new',
			scope: () => ({ schoolId: 'school', academicYearId: 'year' }),
			refresh: async id => history.push('refresh-' + id),
			...writes,
		}),
		...overrides,
	});
	const state = new ClassesPageState(() => new URL('https://school.test/configuration/structure/classes'), directory);
	return { state, history, switchSchool: () => { identity = 'other'; } };
}

test('class configuration preserves omitted fields, clears explicit nulls and refreshes after commit', async () => {
	const requests: unknown[] = [];
	const { state, history } = classes({ update: async input => requests.push(input) });
	const draft = { classGroupId: group.id, name: ' 6B ', successMessage: 'Saved' };
	expect(await state.updateClassGroup({ ...draft, classGroupId: 'unknown' })).toBe(false);
	expect(await state.updateClassGroup(draft)).toBe(true);
	expect(requests).toEqual([{ classGroupId: 'class', name: '6B', capacity: 30, attendanceMode: 'session', homeroomStaffId: 'staff' }]);
	expect(history).toEqual(['refresh-class', 'Saved']);
	expect(await state.updateClassGroup({ ...draft, capacity: null, homeroomStaffId: null })).toBe(true);
	expect(requests[1]).toMatchObject({ capacity: null, homeroomStaffId: null });
	state.dispose();
});

test('class creation excludes duplicates and ignores late feedback from the previous school', async () => {
	const reply = deferred<unknown>();
	const requests: unknown[] = [];
	const { state, history, switchSchool } = classes({ create: (row) => { requests.push(row); return reply.promise; } });
	const draft = { name: ' 6C ', gradeLevelId: 'level', successMessage: 'Saved' };
	const pending = state.createClassGroup(draft);
	expect(await state.createClassGroup(draft)).toBe(false);
	expect(requests).toHaveLength(1);
	expect(requests[0]).toMatchObject({ id: 'new', name: '6C', schoolId: 'school', academicYearId: 'year', capacity: null, attendanceMode: 'session' });
	switchSchool();
	reply.resolve({});
	expect(await pending).toBe(false);
	expect(history).toEqual([]);
	state.dispose();
});

test('homeroom replacement removes the old assignment first and stops if the actor changes', async () => {
	const removal = deferred<void>();
	const calls: unknown[] = [];
	const { state, switchSchool } = classes({
		removeTeacher: input => { calls.push(input); return removal.promise; },
		assignTeacher: async input => calls.push(input),
	});
	const base = { classGroupId: 'class', academicYearId: 'year' };
	expect(await state.setHomeroomTeacher({ ...base, teacherId: 'old' })).toBe(true);
	expect(calls).toBeEmpty();
	const saving = state.setHomeroomTeacher({ ...base, teacherId: 'new' });
	await Promise.resolve();
	expect(calls).toEqual([{ teacherAssignmentId: 'old' }]);
	switchSchool();
	removal.resolve();
	expect(await saving).toBe(false);
	expect(calls).toHaveLength(1);
	state.dispose();
});

test('clearing class assignments cancels late profile reads and resets local state', async () => {
	const sources = deferred<Awaited<ReturnType<ClassDirectory['homeroom']>>>();
	const { state } = classes({}, { homeroom: () => sources.promise });
	const pending = state.loadProfileTeachers('class');
	state.dispose();
	sources.resolve({ teachersRaw: [], teacherAssignmentsRaw: [] });
	await pending;
	expect(state.profileClassGroupId).toBeNull();
	expect(state.staffAssignments).toBeEmpty();
});

test('offering conflicts allow retry with the new revision and invalidate dependent lists only on success', async () => {
	const { history, mutate } = effects();
	const calls: unknown[] = [];
	const change = subjectOfferings({
		mutate,
		offer: async (input) => {
			calls.push(input);
			if (calls.length === 1)
				throw new Error('conflict');
			return {};
		},
	}, () => 'scope');
	const command = { classSubjectId: 'math', isOffered: true, expectedParticipationRevision: 1 };
	expect(await change(command)).toBe(false);
	expect(history).toEqual(['conflict']);
	const retry = { ...command, expectedParticipationRevision: 2 };
	const saving = change({ ...retry, successMessage: 'Saved' });
	expect(await change(retry)).toBe(false);
	expect(await saving).toBe(true);
	expect(calls).toEqual([command, retry]);
	expect(history).toEqual(['conflict', 'subjects', 'subjectEnrollments', 'attendance', 'evaluations', 'planning', 'reportCards', 'Saved']);
});

function assessments(create: AssessmentSetup['create']) {
	const clock = testClock();
	const rows: Evaluation[] = [];
	let period = 'period';
	const { history, mutate } = effects();
	const save = assessmentSetup({
		mutate, create, period: () => period, nextId: clock.id, today: () => '2026-09-17', now: () => new Date(clock.now()).toISOString(),
	}, {
		subjectsFor: () => [{ id: 'math', name: 'Math' }],
		studentsFor: () => [{ id: 'student' }],
		appendEvaluation: row => rows.push(row),
		removeEvaluation(id) { rows.splice(rows.findIndex(row => row.id === id), 1); },
	}, () => 'scope');
	return { save, rows, history, setPeriod: (id: string) => { period = id; } };
}

const draft = { classGroupId: group.id, classSubjectId: 'math', maxScore: 20, title: ' Quiz ', startsAt: '2026-09-18T09:00:00Z', endsAt: '2026-09-18T10:00:00Z' };

test('assessment creation validates period and timing and rolls back rejected optimistic entries', async () => {
	const calls: unknown[] = [];
	const { save, rows, history, setPeriod } = assessments(async input => {
		calls.push(input);
		if (calls.length === 1)
			throw new Error('rejected');
		return {
			...input,
			marksStatus: 'draft',
			marksRevision: 0,
			marksReview: { rosterStudentIds: [], markEditorSubjectIds: {}, editedBySubjectIds: [], history: [] },
		};
	});
	expect(await save({ ...draft, endsAt: undefined })).toBeNull();
	setPeriod('');
	expect(await save(draft)).toBeNull();
	expect(calls).toBeEmpty();
	setPeriod('new');
	const saving = save(draft);
	expect(rows[0]).toMatchObject({ title: 'Quiz', subject: 'Math', total: 1, graded: 0 });
	expect(await save(draft)).toBeNull();
	expect(await saving).toBeNull();
	expect(rows).toBeEmpty();
	expect(await save({ ...draft, kind: 'homework', dueAt: '2026-09-20' })).toBe(rows[0]!.id);
	expect(calls[1]).toMatchObject({ periodId: 'new', title: 'Quiz', coefficient: 1, dueAt: '2026-09-20', startsAt: null, endsAt: null, attachments: [] });
	expect(history).toEqual(['rejected', 'evaluations']);
});

test('a rejected assessment in a previous period cannot remove a new local entry', async () => {
	const gate = deferred<void>();
	const { save, rows, history, setPeriod } = assessments(async () => { await gate.promise; throw new Error('late'); });
	const saving = save(draft);
	setPeriod('new');
	rows[0]!.title = 'Refreshed';
	gate.resolve();
	expect(await saving).toBeNull();
	expect(rows[0]?.title).toBe('Refreshed');
	expect(history).toBeEmpty();
});

test('editing an assessment preserves omitted values and deleting restores the row on rejection', async () => {
	const { EvaluationsPageState } = await import('../../src/routes/(app)/classes/[classId]/evaluations/evaluations-page.svelte');
	const sent: unknown[] = [];
	const row: Evaluation = { id: 'test', classId: '6a', classSubjectId: 'math', title: 'Old', subject: 'Math', kind: 'homework', date: '2026-01-05', dueDate: '2026-01-05', coefficient: 2, averageMark: 0, outOf: 20, graded: 0, total: 1, attachments: [], submissions: [], submittedCount: 0 };
	let reject = false;
	const existing = { ...row, classGroupId: row.classId, periodId: 'term', description: 'keep', dueAt: row.dueDate, maxScore: 20,
		marksStatus: 'draft' as const, marksRevision: 0, marksReview: { rosterStudentIds: [], markEditorSubjectIds: {}, editedBySubjectIds: [], history: [] } };
	const port = fakePort<ConstructorParameters<typeof EvaluationsPageState>[1]>({
		period: () => 'term',
		editable: async () => existing,
		update: async input => { sent.push(input); return existing; },
		remove: async input => { sent.push(input); return {}; },
		async mutate(options) {
			options.apply?.();
			const result = await options.request();
			if (!reject) return result;
			options.rollback?.();
			return null;
		},
	});
	const page = new EvaluationsPageState(() => new URL('https://school.test/classes/6a/evaluations'), port);
	page.seed('6a', { evaluations: [row] });
	expect(await page.updateEvaluation({ assessmentId: 'test', classSubjectId: 'math', title: '  Exam  ' })).toBe(true);
	expect(sent[0]).toMatchObject({ assessmentId: 'test', title: 'Exam', description: 'keep', dueAt: row.dueDate, coefficient: 2, maxScore: 20 });
	for (reject of [true, false]) {
		expect(await page.deleteEvaluation({ assessmentId: 'test' })).toBe(!reject);
		expect(page.slice?.evaluations.map(item => item.title)).toEqual(reject ? ['Exam'] : []);
	}
	expect(sent.slice(1)).toEqual([{ assessmentId: 'test' }, { assessmentId: 'test' }]);
	page.dispose();
});
