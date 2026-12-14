import { fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import type { GradeLevelsPort } from '../../src/routes/(app)/configuration/structure/levels/application/grade-levels';
import { GradeLevelsPageState } from '../../src/routes/(app)/configuration/structure/levels/grade-levels-page.svelte';
import type { PermissionProfilesPort } from '../../src/routes/(app)/configuration/permission-profiles/application/permission-profiles';
import { PermissionProfilesPageState } from '../../src/routes/(app)/configuration/permission-profiles/permission-profiles-page.svelte';
import type { DisciplinePort } from '../../src/routes/(app)/configuration/other/discipline/application/discipline';
import { DisciplinePageState } from '../../src/routes/(app)/configuration/other/discipline/discipline-page.svelte';
import type { SubjectCategoriesPort } from '../../src/routes/(app)/configuration/other/subject-categories/application/subject-categories';
import { SubjectCategoriesPageState } from '../../src/routes/(app)/configuration/other/subject-categories/subject-categories-page.svelte';

function catalog() {
	const calls: unknown[] = [];
	let school = 'school';
	return {
		calls,
		leave: () => { school = ''; },
		port: { newId: () => 'new', schoolId: () => school, navigate: () => {} },
		async record(input: unknown): Promise<never> {
			calls.push(input);
			throw new Error('rejected');
		},
	};
}

// Exercise the real state and payload construction with a rejecting transport.
async function reject<T>(options: { request: () => Promise<T>; apply?: () => void; rollback?: () => void }) {
	options.apply?.();
	try {
		return await options.request();
	}
	catch {
		options.rollback?.();
		return null;
	}
}

test('grade-levels create, edit and delete preserve identifiers and reject a missing school', async () => {
	const { calls, port, record, leave } = catalog();
	const state = new GradeLevelsPageState(fakePort<GradeLevelsPort>({
		...port,
		configureGradeLevel: record,
		deleteGradeLevels: record,
		runGradeLevelsRouteMutation: reject,
	}), () => new URL('https://school.test/configuration/structure/levels'));
	const draft = { name: ' New ', shortName: ' Six ', cycle: ' Middle ', order: 1 };
	expect(await state.saveGradeLevel(draft)).toBe(false);
	expect(await state.saveGradeLevel({ ...draft, id: 'old', name: ' Revised ' })).toBe(false);
	expect(await state.deleteGradeLevel({ gradeLevelId: 'old' })).toBe(false);
	expect(calls[0]).toMatchObject({ id: 'new', name: 'New' });
	expect(calls[1]).toMatchObject({ id: 'old', name: 'Revised' });
	expect(calls[2]).toEqual({ id: 'old' });
	leave();
	expect(await state.saveGradeLevel(draft)).toBe(false);
	expect(calls).toHaveLength(3);
	state.filters.dispose();
});

test('permission-profiles create, edit and delete preserve identifiers and reject a missing school', async () => {
	const { calls, port, record, leave } = catalog();
	const state = new PermissionProfilesPageState(fakePort<PermissionProfilesPort>({
		...port,
		configurePermissionProfile: record,
		deleteStaffPermissionProfiles: record,
		runPermissionProfilesRouteMutation: reject,
	}), () => new URL('https://school.test/configuration/permission-profiles'));
	const draft = { name: ' New ', permissions: [] };
	expect(await state.saveProfile(draft)).toBe(false);
	expect(await state.saveProfile({ ...draft, id: 'old', name: ' Revised ' })).toBe(false);
	expect(await state.deleteProfile({ profileId: 'old' })).toBe(false);
	expect(calls[0]).toMatchObject({ id: 'new', name: 'New' });
	expect(calls[1]).toMatchObject({ id: 'old', name: 'Revised' });
	expect(calls[2]).toEqual({ id: 'old' });
	leave();
	expect(await state.saveProfile(draft)).toBe(false);
	expect(calls).toHaveLength(3);
	state.filters.dispose();
});

test('discipline create, edit and delete preserve identifiers and reject a missing school', async () => {
	const { calls, port, record, leave } = catalog();
	const state = new DisciplinePageState(fakePort<DisciplinePort>({
		...port,
		configureDisciplinaryAction: record,
		removeDisciplinaryAction: record,
		runDisciplineRouteMutation: reject,
	}), () => new URL('https://school.test/configuration/other/discipline'));
	const draft = { name: ' New ', kind: 'reward' as const };
	expect(await state.saveAction(draft)).toBe(false);
	expect(await state.saveAction({ ...draft, id: 'old', name: ' Revised ' })).toBe(false);
	expect(await state.deleteAction({ actionId: 'old' })).toBe(false);
	expect(calls[0]).toMatchObject({ id: 'new', name: 'New' });
	expect(calls[1]).toMatchObject({ id: 'old', name: 'Revised' });
	expect(calls[2]).toEqual({ disciplinaryActionId: 'old' });
	leave();
	expect(await state.saveAction(draft)).toBe(false);
	expect(calls).toHaveLength(3);
	state.filters.dispose();
});

test('subject-categories create, edit and delete preserve identifiers and reject a missing school', async () => {
	const { calls, port, record, leave } = catalog();
	const state = new SubjectCategoriesPageState(fakePort<SubjectCategoriesPort>({
		...port,
		configureSubjectCategory: record,
		deleteSubjectCategories: record,
		runSubjectCategoriesRouteMutation: reject,
	}), () => new URL('https://school.test/configuration/other/subject-categories'));
	const draft = { name: ' New ' };
	expect(await state.saveCategory(draft)).toBe(false);
	expect(await state.saveCategory({ ...draft, id: 'old', name: ' Revised ' })).toBe(false);
	expect(await state.deleteCategory({ categoryId: 'old' })).toBe(false);
	expect(calls[0]).toMatchObject({ id: 'new', name: 'New' });
	expect(calls[1]).toMatchObject({ id: 'old', name: 'Revised' });
	expect(calls[2]).toEqual({ id: 'old' });
	leave();
	expect(await state.saveCategory(draft)).toBe(false);
	expect(calls).toHaveLength(3);
	state.filters.dispose();
});

test('module create and delete target the displayed grade level and pin its configuration revision', async () => {
	const { SubjectsPageState } = await import('../../src/routes/(app)/configuration/structure/subjects/subjects-page.svelte');
	const { record, calls } = catalog();
	const state = new SubjectsPageState(fakePort<ConstructorParameters<typeof SubjectsPageState>[0]>({
		configureReportModules: record, runSubjectsRouteMutation: reject,
	}), () => new URL('https://school.test/configuration/structure/subjects'));
	const common = { gradeLevelId: '6a', academicYearId: 'year', expectedRevision: 3 };
	const create = { ...common, action: 'save' as const, module: { id: 'arts', name: 'Arts', order: 1, weightingMode: 'explicit' as const }, requestId: 'create' };
	const remove = { ...common, action: 'delete' as const, moduleId: 'arts', requestId: 'remove' };
	expect(await state.configureModules(create)).toBe(false);
	expect(await state.configureModules(remove)).toBe(false);
	expect(calls).toEqual([create, remove]);
});

test('subject chapter creation, revision and deletion stay in the chosen progression', async () => {
	const { SubjectProgressionTabState } = await import('../../src/routes/(app)/configuration/structure/subjects/[[id]]/(tabs)/progression/subject-progression-tab.svelte');
	const tab = new SubjectProgressionTabState(fakePort<ConstructorParameters<typeof SubjectProgressionTabState>[0]>({}));
	tab.slice = { subjectKey: 'math', classSubjectId: 'class-math', catalogSubjectId: 'math', classGroupId: '6a', rows: [], isCatalogSubject: true };
	const row = { id: 'chapter', name: 'Numbers', sequenceOrder: 1 };
	tab.upsertRow(row);
	expect(tab.rowsFor('math')).toEqual([row]);
	expect(tab.rowsFor('other')).toEqual([]);
	const revised = { ...row, name: 'Fractions' };
	tab.upsertRow(revised);
	expect(tab.rowsFor('math')).toEqual([revised]);
	tab.removeRow(row.id);
	expect(tab.rowsFor('math')).toEqual([]);
	tab.clear();
});

test('calendar edits preserve identifiers and map school and class scopes', async () => {
	const { calendarSavePayload, defaultBlocksTimetable } = await import('../../src/routes/(app)/school/calendar/application/event');
	const identity = { id: 'event', schoolId: 'school', academicYearId: 'year', createdAt: '2026-01-01' };
	const dates = { startDate: '2026-04-02', endDate: '2026-04-03' };
	const holiday = calendarSavePayload({ ...identity, ...dates, title: '', kind: 'other', isNonSchoolDay: false, scopeKind: 'school' },
		{ ...dates, title: 'Break', description: '', type: 'vacation', scope: 'all', blocksTimetable: defaultBlocksTimetable('vacation') });
	expect(holiday).toEqual({ ...identity, ...dates, title: 'Break', description: '', kind: 'break', scopeKind: 'school', scopeId: null, startTime: null, endTime: null, location: null, isNonSchoolDay: true });
	const ceremony = calendarSavePayload(holiday, { ...dates, title: 'Awards', description: '', type: 'ceremony', scope: ['class'], location: 'Hall', blocksTimetable: true });
	expect(ceremony).toEqual({ ...holiday, title: 'Awards', kind: 'event', scopeKind: 'class_group', scopeId: 'class', location: 'Hall', isNonSchoolDay: false });
});

test('assignment hub rolls back rejected creates and removals and allows retry', async () => {
	const { createTeacherAssignmentActions } = await import('../../src/routes/(app)/configuration/tools/teacher-assignments/application/actions');
	const assignment = { id: 'assignment', teacherId: 'p', classGroupId: 'class', academicYearId: 'year', kind: 'homeroom' as const, status: 'active' as const };
	type State = Parameters<ReturnType<typeof createTeacherAssignmentActions>['saveTeacherAssignmentOnHub']>[0];
	const state: State = {
		assignments: [],
		upsertAssignment(row) { this.assignments = [row]; },
		removeAssignment(id) { this.assignments = this.assignments.filter(row => row.id !== id); },
	};
	const sent: unknown[] = [];
	let reject = true;
	const actions = createTeacherAssignmentActions({
		assign: async row => { sent.push(row); expect(state.assignments).toEqual([row]); return reject ? null : row; },
		remove: async id => { sent.push(id); expect(state.assignments).toEqual([]); return reject ? null : id; },
		async mutate(options) {
			options.apply();
			const result = await options.request();
			if (result === null) options.rollback();
			return result;
		},
	});
	for (reject of [true, false]) {
		expect(await actions.saveTeacherAssignmentOnHub(state, { assignment })).toBe(!reject);
		expect(state.assignments).toEqual(reject ? [] : [assignment]);
	}
	for (reject of [true, false]) {
		expect(await actions.deleteTeacherAssignmentOnHub(state, { id: assignment.id })).toBe(!reject);
		expect(state.assignments).toEqual(reject ? [assignment] : []);
	}
	expect(sent).toEqual([assignment, assignment, assignment.id, assignment.id]);
});
