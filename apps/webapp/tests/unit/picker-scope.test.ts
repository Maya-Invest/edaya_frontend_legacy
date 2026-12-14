import { derivedValue } from '$tests/support/derived.svelte';
import { deferred } from '@edaya/web-testing';
import { expect, mock, test } from 'bun:test';
import { PeoplePickerState } from '$lib/people-picker.svelte';
import { ScopeBuilderDataState } from '$lib/smart-components/scope-builder/scope-builder-data-state.svelte';

test('switching school, actor, year or grants during a load hides prior options and ignores late responses', async () => {
	const scope = { schoolId: 'school', academicYearId: 'year', identity: 'initial' };
	const old = deferred<string[]>();
	const read = mock(async () => scope.identity === 'initial' ? old.promise : [scope.identity]);
	const state = new PeoplePickerState({ scope: () => ({ ...scope }), read }, true);
	const first = state.ensureLoaded();
	await state.ensureLoaded();
	expect(read).toHaveBeenCalledTimes(1);
	for (const identity of ['other school', 'other actor', 'other year', 'lost grant']) {
		scope.identity = identity;
		expect(state.options).toEqual([]);
		await state.ensureLoaded();
		expect(state.options).toEqual([identity]);
	}
	old.resolve(['old']);
	await first;
	expect(state.options).toEqual(['lost grant']);
	state.reset();
	expect(state.options).toEqual([]);
	expect(state.loaded).toBe(false);
});

test('only staff require a year and a failed load can be retried', async () => {
	const scope = () => ({ schoolId: 'school', academicYearId: '', identity: 'account' });
	const read = mock(async () => ['student']);
	read.mockRejectedValueOnce(new Error('temporary'));
	await new PeoplePickerState({ scope, read }, true).ensureLoaded();
	expect(read).not.toHaveBeenCalled();
	const students = new PeoplePickerState({ scope, read }, false);
	await expect(students.ensureLoaded()).rejects.toThrow('temporary');
	expect(students.loading).toBe(false);
	await students.ensureLoaded();
	expect(students.options).toEqual(['student']);
});

test('a closed scope editor ignores late options even if the transport completes after reset', async () => {
	const options = deferred<{ id: string; gradeLevelId: string; name: string }[]>();
	const state = new ScopeBuilderDataState({ fetchGradeSubjectOptions: () => options.promise });
	const loading = state.load('school', 'year', new AbortController().signal);
	state.reset();
	options.resolve([{ id: 'subject', gradeLevelId: 'level', name: 'Subject' }]);
	await loading;
	expect(state.subjectsForGrade('level')).toEqual([]);
	expect(state.loading).toBe(false);
});

test('a picker binding read before the first effect receives the loaded choices', async () => {
	const state = new PeoplePickerState({
		scope: () => ({ identity: 'actor', schoolId: 'school', academicYearId: 'year' }),
		read: async () => ['Student'],
	}, false);
	const choices = derivedValue(() => state.options);
	expect(choices()).toEqual([]);
	await state.ensureLoaded();
	expect(choices()).toEqual(['Student']);
});
