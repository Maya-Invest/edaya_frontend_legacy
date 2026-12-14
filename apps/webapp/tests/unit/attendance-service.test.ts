import type { components } from '$lib/api/schema';
import type { AttendancePort, AttendanceReviewPort, StudentAttendancePort } from '$lib/application/attendance';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { recordAttendance } from '$lib/application/attendance';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';

const { AttendanceReviewState } = await import('$lib/smart-components/attendance-review/attendance-review-state.svelte');
const { StudentAttendanceTabState } = await import('../../src/routes/(app)/school/students/[[id]]/(tabs)/attendance/student-attendance-tab.svelte');

const occurrence = { kind: 'lesson' as const, lessonSessionId: 'math' };
const pupils = ['one', 'two'].map(id => ({ id, firstName: id, lastName: 'Diop' }));
const call = { key: 'lesson:math', version: 3, submitted: false, students: pupils, entries: [], records: [] };

test('an actor change during the initial read prevents submission and ID allocation', async () => {
	let active = true;
	const loading = deferred<typeof call>();
	const port = fakePort<AttendancePort>({ read: () => loading.promise });
	const pending = recordAttendance(port, occurrence, { one: 'late', two: 'present' }, { current: () => active });
	active = false;
	loading.resolve(call);
	await pending;
});

test('correction retries read the new official marks and skip changes already accepted', async () => {
	const clock = testClock();
	const records = pupils.map(({ id }) => ({ id, studentId: id, status: 'present' as const, workflowVersion: 4 }));
	const writes: string[] = [];
	let failed = false;
	const port = fakePort<AttendancePort>({
		read: async () => ({ ...call, submitted: true, records }),
		correct: async (input) => {
			writes.push(input.recordId);
			expect(input.expectedVersion).toBe(4);
			if (!failed && input.recordId === 'two') {
				failed = true;
				throw new Error('conflict');
			}
			Object.assign(records.find(row => row.id === input.recordId)!, { status: input.status, workflowVersion: 5 });
		},
		nextId: clock.id,
	});
	const save = () => recordAttendance(port, occurrence, { one: 'late', two: 'absent' });
	await expect(save()).rejects.toThrow('conflict');
	await save();
	expect(writes).toEqual(['one', 'two', 'two']);
});

test('permission loss after one accepted correction stops the next request', async () => {
	const writes: string[] = [];
	const port = fakePort<AttendancePort>({
		read: async () => ({ ...call, submitted: true, records: pupils.map(({ id }) => ({ id, studentId: id, status: 'present', workflowVersion: 2 })) }),
		correct: async input => writes.push(input.recordId),
		nextId: testClock().id,
	});
	await recordAttendance(port, occurrence, { one: 'late', two: 'absent' }, { current: () => writes.length === 0 });
	expect(writes).toEqual(['one']);
});

test('a pending student absence is single submission and teardown suppresses feedback', async () => {
	const wait = deferred<void>();
	const feedback: string[] = [];
	const calls: unknown[] = [];
	const identity = () => 'scope';
	const port = fakePort<StudentAttendancePort>({
		identity,
		canRecord: () => true,
		record: async (occurrence, marks) => {
			calls.push({ occurrence, marks });
			await wait.promise;
		},
		mutate: options => executeMutation(options, {
			success: message => feedback.push(message),
			error: message => feedback.push(message),
			bump: key => feedback.push(key),
			translate: key => key,
		}),
	});
	const tab = new StudentAttendanceTabState({ identity, denied: () => false }, port);
	const input = { studentId: 'one', classGroupId: 'group', date: '2026-12-13', status: 'absent' as const };
	const pending = tab.recordAbsence(input);
	expect(await tab.recordAbsence(input)).toBe(false);
	tab.clear();
	wait.resolve();
	expect(await pending).toBe(false);
	expect(calls).toEqual([{ occurrence: { kind: 'daily', classGroupId: 'group', date: '2026-12-13' }, marks: { one: 'absent' } }]);
	expect(feedback).toEqual([]);
});

type Attendance = components['schemas']['Attendance'];
const record: Attendance = { id: 'one', schoolId: 'school', sheetId: 'lesson:math', studentId: 'pupil', status: 'absent', justificationStatus: 'pending' };
const url = new URL('https://test.local/classes/group/attendance');

test('review submits one trimmed decision and cannot restore a closed record', async () => {
	const reply = deferred<Attendance>();
	const commands: unknown[] = [];
	const state = new AttendanceReviewState({
		identity: () => 'scope',
		read: async () => record,
		save: async (command) => {
			commands.push(command);
			return reply.promise;
		},
	});
	await state.query(record.id, url);
	const saving = state.save('excused', ' medical ', '  ');
	expect(await state.save('rejected', 'second', '')).toBe(false);
	state.clear();
	reply.resolve({ ...record, justificationStatus: 'excused' });
	expect(await saving).toBe(false);
	expect(state.record).toBeNull();
	expect(state.busy).toBe(false);
	expect(commands).toEqual([{ decision: 'excused', reason: 'medical', notes: null, lessonSessionId: 'math', studentId: 'pupil' }]);
});

test('an older review response cannot replace a later record or authorize a new actor', async () => {
	const delayed = deferred<Attendance>();
	let scope = 'owner';
	const state = new AttendanceReviewState(fakePort<AttendanceReviewPort>({
		identity: () => scope,
		read: async id => id === 'one' ? delayed.promise : { ...record, id },
	}));
	const first = state.query('one', url);
	await state.query('two', url);
	delayed.resolve(record);
	await first;
	expect(state.record?.id).toBe('two');
	scope = 'other';
	expect(await state.save('excused', 'medical', '')).toBe(false);
});
