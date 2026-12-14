import type { StaffFeedbackOptions } from '../../src/lib/api/family-feedback-types';
import { expect, mock, test } from 'bun:test';

const { FeedbackPickerState } = await import('../../src/routes/(app)/school/family-feedback/lib/feedback-picker.svelte');

function schedule(run: () => void, delay: number) {
	expect(delay).toBe(200);
	let cancelled = false;
	queueMicrotask(() => {
		if (!cancelled)
			run();
	});
	return () => { cancelled = true; };
}

const baseOptions: StaffFeedbackOptions = {
	templates: [
		{ id: 'tpl-1', title: 'Standard Feedback', description: null, questionCount: 4, allowComment: true, isDefault: true },
	],
	classGroups: [
		{ id: 'cls-1', name: '6e A', gradeLevelId: 'gl-6', subjectTeacherCount: 5, activeStudentCount: 28 },
	],
};

test('a superseded search cannot replace the choices for the current query', async () => {
	const firstRead = Promise.withResolvers<void>();
	const secondRead = Promise.withResolvers<void>();
	const oldPage = Promise.withResolvers<StaffFeedbackOptions>();
	const read = mock(async (_signal: AbortSignal, q?: string) => {
		if (q === 'old') {
			firstRead.resolve();
			return oldPage.promise;
		}
		secondRead.resolve();
		return {
			templates: baseOptions.templates,
			classGroups: [{ id: 'cls-2', name: '5e B', gradeLevelId: 'gl-5', subjectTeacherCount: 4, activeStudentCount: 24 }],
		};
	});
	const picker = new FeedbackPickerState({ options: baseOptions, optionScope: 'year', readOptions: read, handleOptionsDenial: () => false }, schedule);
	picker.search('old');
	await firstRead.promise;
	const oldSignal = read.mock.lastCall![0];
	picker.search('  new ');
	expect(oldSignal.aborted).toBe(true);
	await secondRead.promise;
	oldPage.resolve(baseOptions);
	await new Promise<void>(resolve => setImmediate(resolve));
	expect(read.mock.calls.map(call => call[1])).toEqual(['old', 'new']);
	expect(picker.classGroups.map(row => row.id)).toEqual(['cls-2']);
	expect(picker.status).toBe('ready');
});

test('failed search can be retried and cancellation discards pending results', async () => {
	const read = mock(async (_signal: AbortSignal, _q?: string) => baseOptions);
	const source = { options: baseOptions, optionScope: 'year', readOptions: read, handleOptionsDenial: () => false };
	const picker = new FeedbackPickerState(source, schedule);

	read.mockRejectedValueOnce(new Error('temporarily unavailable'));
	picker.search('6e');
	await new Promise<void>(resolve => setImmediate(resolve));
	expect(picker.status).toBe('error');

	read.mockResolvedValueOnce({
		templates: baseOptions.templates,
		classGroups: [{ id: 'cls-3', name: '6e C', gradeLevelId: 'gl-6', subjectTeacherCount: 6, activeStudentCount: 30 }],
	});
	await picker.retry();
	expect(picker.status).toBe('ready');
	expect(picker.classGroups.map(row => row.id)).toEqual(['cls-3']);

	const pending = Promise.withResolvers<StaffFeedbackOptions>();
	read.mockImplementationOnce(async () => pending.promise);
	const latest = picker.retry();
	picker.cancel();
	pending.resolve({ templates: [], classGroups: [{ id: 'obsolete', name: 'Old', gradeLevelId: null, subjectTeacherCount: 0, activeStudentCount: 0 }] });
	await latest;
	expect(picker.classGroups.map(row => row.id)).toEqual(['cls-3']);
});
