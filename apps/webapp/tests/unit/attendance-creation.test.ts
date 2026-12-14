import type { AttendanceDay } from '../../src/lib/types/school';
import type { SessionAttendanceRow } from '../../src/lib/types/session-detail';
import { ApiError } from '@maya-invest/edaya-api-client';
import type { AttendanceDirectory } from '../../src/routes/(app)/classes/[classId]/attendance/application/directory';
import type { ClassNode } from '$lib/types/school';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { beforeEach, describe, expect, test } from 'bun:test';

const { AttendanceDayDetailState } = await import('../../src/routes/(app)/classes/[classId]/attendance/[[id]]/attendance-day-detail.svelte');
const versions: string[] = [];
const errors: string[] = [];
const requests: Array<{ classGroupId: string; date: string; attendanceByStudent: Record<string, string> }> = [];
const academic = { schoolScopeId: 'school', yearId: 'year', schools: [{ id: 'school', timeZone: 'America/Toronto' }], classes: [{ id: 'a', schoolId: 'school', attendanceMode: 'daily' }] };
let allowed = true;
let failWrite = false;
let failRefresh = false;
let failRead = false;
let readError: Error | undefined;
let waitForDuplicate: Promise<AttendanceDay | undefined> | undefined;
let duplicate: AttendanceDay | undefined;
let persisted: AttendanceDay[] = [];
let roster: SessionAttendanceRow[] = [];
let waitForRoster: Promise<SessionAttendanceRow[]> | undefined;
let waitForWrite: Promise<void> | undefined;
const date = '2026-01-01';
const marks = { s1: 'absent' as const, s2: 'late' as const };
const day = { id: `daily:a:${date}`, classId: 'a', date, label: 'attendanceDay.dailyRollCall', totalStudents: 2, recordedCount: 2 };
function directory(overrides: Partial<AttendanceDirectory> = {}) {
	const clock = testClock();
	return fakePort<AttendanceDirectory>({
		identity: () => academic.schoolScopeId + '|' + academic.yearId,
		classFor: id => academic.classes.find(group => group.id === id) as ClassNode | undefined,
		canRecord: () => allowed,
		timeZone: () => academic.schools[0]!.timeZone,
		today: () => new Date(clock.now()).toISOString().slice(0, 10),
		createModals: () => fakePort({}),
		versions: () => ({ markLoaded() {}, isStale: () => false }),
		translate: key => key,
		error: message => errors.push(message),
		roster: async () => {
			if (readError) throw readError;
			if (failRead) throw new Error('Unavailable');
			return waitForRoster ?? roster;
		},
		loadError: error => error instanceof ApiError && error.status === 403 ? 'denied' : error instanceof ApiError && error.status === 404 ? 'unavailable' : 'error',
		duplicate: async () => {
			if (failRead) throw new Error('Unavailable');
			return waitForDuplicate ?? duplicate;
		},
		days: async () => {
			if (failRefresh) throw new Error('Unavailable');
			return { attendanceDays: persisted };
		},
		mutate: options => executeMutation(options, {
			bump: key => versions.push(key),
			error: message => errors.push(message),
			success: () => {},
			translate: key => key,
		}),
		record: async (occurrence, marks, options) => {
			expect(options.newCallOnly).toBe(true);
			if (occurrence.kind !== 'daily') throw new Error('Expected daily call');
			requests.push({ classGroupId: occurrence.classGroupId, date: occurrence.date, attendanceByStudent: marks });
			if (waitForWrite) await waitForWrite;
			if (failWrite) throw new Error('Write failed');
			persisted = [day];
		},
		...overrides,
	});
}
const { AttendancePageState } = await import('../../src/routes/(app)/classes/[classId]/attendance/attendance-page.svelte');
async function page(overrides: Partial<AttendanceDirectory> = {}) {
	const state = new AttendancePageState(() => new URL('http://local/classes/a/attendance'), directory(overrides));
	state.seed('a', { attendanceDays: [] });
	await state.loadCreationRoster();
	return state;
}
beforeEach(() => {
	versions.length = errors.length = requests.length = 0;
	allowed = true;
	failWrite = failRead = failRefresh = false;
	duplicate = undefined;
	readError = undefined;
	waitForDuplicate = undefined;
	persisted = [];
	waitForRoster = undefined;
	waitForWrite = undefined;
	academic.yearId = 'year';
	academic.classes[0]!.attendanceMode = 'daily';
	roster = ['s1', 's2'].map(studentId => ({ studentId, studentName: studentId, studentInitials: studentId }));
});
describe('new daily roll call', () => {
	test('saves once, excludes non-roster IDs, and reloads the persisted occurrence', async () => {
		const state = await page();
		expect(await state.createRollCall(date, { ...marks, outsider: 'present' })).toEqual(day);
		expect(requests).toHaveLength(1);
		expect(requests[0]).toMatchObject({ classGroupId: 'a', date, attendanceByStudent: marks });
		expect(state.daysFor('a')).toEqual([day]);
		expect(versions).toEqual(['attendance']);
		const reloaded = await page();
		await reloaded.refreshSlice('a');
		expect(reloaded.daysFor('a')).toEqual([day]);
	});
	test('requires permission, daily mode, a complete nonempty roster, and a valid date', async () => {
		const state = await page();
		for (const invalid of ['', '2099-01-01', '2026-02-30']) expect(await state.createRollCall(invalid, marks)).toBeNull();
		expect(await state.createRollCall(date, { s1: 'present' })).toBeNull();
		allowed = false;
		expect(await state.createRollCall(date, marks)).toBeNull();
		allowed = true;
		academic.classes[0]!.attendanceMode = 'session';
		expect(await state.createRollCall(date, marks)).toBeNull();
		academic.classes[0]!.attendanceMode = 'daily';
		roster = [];
		await state.loadCreationRoster();
		expect(await state.createRollCall(date, {})).toBeNull();
		expect(requests).toHaveLength(0);
	});
	test('existing dates refresh without writing over records', async () => {
		const state = await page();
		duplicate = day;
		persisted = [day];
		expect(await state.createRollCall(date, marks)).toBeNull();
		expect(requests).toHaveLength(0);
		expect(state.daysFor('a')).toEqual([day]);
		expect(errors).toEqual(['attendanceDay.alreadyExists']);
	});
	test('read failures fail closed; write failures roll back and permit retry', async () => {
		const state = await page();
		failRead = true;
		expect(await state.createRollCall(date, marks)).toBeNull();
		expect(requests).toHaveLength(0);
		failRead = false;
		failWrite = true;
		expect(await state.createRollCall(date, marks)).toBeNull();
		expect(state.daysFor('a')).toEqual([]);
		expect(versions).toEqual([]);
		expect(state.creating).toBe(false);
		failWrite = false;
		expect(await state.createRollCall(date, marks)).toEqual(day);
	});
	test('refresh failure retains the saved day without resubmitting', async () => {
		const state = await page();
		failRefresh = true;
		expect(await state.createRollCall(date, marks)).toEqual(day);
		expect(state.daysFor('a')).toEqual([day]);
		expect(requests).toHaveLength(1);
		expect(versions).toEqual(['attendance']);
		expect(errors).toEqual(['mutation.savedRefreshFailed']);
		expect(state.creationOutcome).toBe('saved-refresh-failed');
	});
	test('stale roster responses cannot enable submission in another scope', async () => {
		const state = await page();
		let resolve!: (rows: SessionAttendanceRow[]) => void;
		waitForRoster = new Promise(done => { resolve = done; });
		const loading = state.loadCreationRoster();
		academic.yearId = 'other';
		state.cancelRosterLoad();
		resolve(roster);
		await loading;
		expect(state.roster).toEqual([]);
		expect(await state.createRollCall(date, marks)).toBeNull();
	});
	test('double submit sends once and late results do not navigate a changed scope', async () => {
		const state = await page();
		let resolve!: () => void;
		waitForWrite = new Promise(done => { resolve = done; });
		const saving = state.createRollCall(date, marks);
		expect(await state.createRollCall(date, marks)).toBeNull();
		await new Promise(done => setTimeout(done, 0));
		academic.yearId = 'other';
		state.seed('a', { attendanceDays: [] });
		resolve();
		expect(await saving).toBeNull();
		expect(requests).toHaveLength(1);
		expect(state.daysFor('a')).toEqual([]);
	});
});

 test('close/reopen during duplicate lookup cannot send a stale write', async () => {
	const state = await page();
	let resolve!: (value: AttendanceDay | undefined) => void;
	waitForDuplicate = new Promise(done => { resolve = done; });
	const saving = state.createRollCall(date, marks);
	state.cancelRosterLoad();
	await state.loadCreationRoster();
	resolve(undefined);
	expect(await saving).toBeNull();
	expect(requests).toHaveLength(0);
	expect(state.creationOutcome).toBeNull();
 });
 test('duplicate identity remains available when collection refresh fails', async () => {
	const state = await page();
	duplicate = day;
	failRefresh = true;
	expect(await state.createRollCall(date, marks)).toBeNull();
	expect(state.existingCreationDay).toEqual(day);
	expect(state.creationOutcome).toBe('duplicate');
	expect(requests).toHaveLength(0);
 });
 test('roster states preserve authorization, absence and read failure', async () => {
	const state = await page();
	for (const [code, status] of [[403, 'denied'], [404, 'unavailable'], [503, 'error']] as const) {
		readError = new ApiError(code, {});
		await state.loadCreationRoster();
		expect(state.rosterStatus).toBe(status);
		expect(await state.createRollCall(date, marks)).toBeNull();
	}
	readError = undefined;
	roster = [];
	await state.loadCreationRoster();
	expect(state.rosterStatus).toBe('empty');
	allowed = false;
	await state.loadCreationRoster();
	expect(state.rosterStatus).toBe('denied');
	expect(requests).toHaveLength(0);
 });

test('teardown aborts a pending roster and rejects a new submission from the disposed owner', async () => {
	const state = await page();
	const read = deferred<SessionAttendanceRow[]>();
	let signal!: AbortSignal;
	const other = new AttendancePageState(() => new URL('http://local/classes/a/attendance'), directory({
		roster: (_id, request) => {
			signal = request;
			return read.promise;
		},
	}));
	const loading = other.loadCreationRoster();
	other.dispose();
	expect(signal.aborted).toBe(true);
	read.resolve(roster);
	await loading;
	expect(other.roster).toEqual([]);
	expect(state.roster).toHaveLength(2);
	expect(await other.createRollCall(date, marks)).toBeNull();
});

test('losing record permission while the roster is in flight hides the returned pupils', async () => {
	const state = await page();
	const read = deferred<SessionAttendanceRow[]>();
	waitForRoster = read.promise;
	const loading = state.loadCreationRoster();
	allowed = false;
	read.resolve(roster);
	await loading;
	expect(state.rosterStatus).toBe('denied');
	expect(state.roster).toEqual([]);
});

test('a rejected day edit restores only its rows and count, retaining a parallel correction', async () => {
	const saved = deferred<void>();
	const state = await page({ record: async (_, values) => {
		if (values.s1) await saved.promise;
	} });
	state.seed('a', { attendanceDays: [{ ...day, recordedCount: 0 }] });
	const detail = new AttendanceDayDetailState(() => state);
	detail.seed(day.id, roster);
	const first = detail.recordStudentAttendance({ day, studentId: 's1', status: 'absent' });
	expect(await detail.recordBulkAttendance({ day, attendanceByStudent: { s1: 'late', s2: 'late' } })).toBe(false);
	expect(await detail.recordStudentAttendance({ day, studentId: 's2', status: 'present' })).toBe(true);
	expect(state.selectedDay('a', day.id)?.recordedCount).toBe(2);
	saved.reject(new Error('rejected'));
	expect(await first).toBe(false);
	expect(detail.attendanceFor(day.id).map(row => row.status)).toEqual([undefined, 'present']);
	expect(state.selectedDay('a', day.id)?.recordedCount).toBe(1);
	expect(versions).toEqual(['attendance']);
});

test('a cleared day does not accept write feedback or roll back fresh marks with matching IDs', async () => {
	const saved = deferred<void>();
	const state = await page({ record: () => saved.promise });
	const detail = new AttendanceDayDetailState(() => state);
	detail.seed(day.id, roster);
	const write = detail.recordBulkAttendance({ day, attendanceByStudent: marks });
	detail.clear();
	detail.seed(day.id, roster.map(row => ({ ...row, status: 'present' as const })));
	saved.reject(new Error('stale'));
	expect(await write).toBe(false);
	expect(detail.attendanceFor(day.id).map(row => row.status)).toEqual(['present', 'present']);
	expect(errors).toEqual([]);
	expect(versions).toEqual([]);
});
