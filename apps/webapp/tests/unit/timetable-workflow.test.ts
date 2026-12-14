import type { PlanningEvent } from '$lib/types/school';
import type { LogbookSave } from '$lib/types/session-detail';
import type { LessonDraft, PlanningActions } from '../../src/routes/(app)/classes/[classId]/timetable/application/lesson';
import type { TimetablePort } from '../../src/routes/(app)/classes/[classId]/timetable/application/timetable';
import type { LogbookPort } from '../../src/routes/(app)/classes/[classId]/timetable/[id]/(tabs)/logbook/application/logbook';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { emptyTimetableSlice } from '../../src/routes/(app)/classes/[classId]/timetable/lib/timetable-helpers';

const { TimetablePageState } = await import('../../src/routes/(app)/classes/[classId]/timetable/timetable-page.svelte');
const { PlanningTimetableState } = await import('../../src/routes/(app)/classes/[classId]/timetable/planning-timetable-state.svelte');
const { SessionLogbookTabState } = await import('../../src/routes/(app)/classes/[classId]/timetable/[id]/(tabs)/logbook/session-logbook-tab.svelte');

const event: PlanningEvent = {
	id: 'lesson', classId: 'class', title: 'Geometry', kind: 'lesson', day: 'Mon', status: 'pending',
	subject: 'Math', start: '08:00', end: '09:00', startsAt: '2026-12-07T08:00:00Z', endsAt: '2026-12-07T09:00:00Z', room: '2', teacher: 'Sam',
};
const draft: LessonDraft = {
	title: ' Geometry ', classGroupId: 'class', classSubjectId: 'math', day: 'Wed', weekStart: new Date('2026-12-12T10:00Z'), start: '08:00', end: '09:00',
};
function environment() {
	const effects: string[] = [];
	const scope = { actor: 'staff', classId: 'class', selectedId: 'lesson' };
	const clock = testClock();
	const port = {
		identity: () => scope.actor, message: (key: string) => key, notifyError: (message: string) => effects.push(message),
		school: () => 'school', now: clock.now, nextId: clock.id, subject: () => 'sam',
		mutate: <T>(options: Parameters<typeof executeMutation<T>>[0]) => executeMutation(options, {
			bump: key => effects.push(key), success: text => effects.push(text), error: text => effects.push(text), translate: key => key,
		}),
	};
	return { effects, scope, port };
}

test('lesson creation uses the displayed UTC week and reads an existing occurrence when materialization returns an empty batch', async () => {
	const { port, effects } = environment();
	const scheduleId = 'sched-' + port.now().toString(36);
	const created: unknown[] = [];
	const page = new PlanningTimetableState(fakePort<PlanningActions>({
		...port, create: async input => created.push(input), materialize: async () => [], find: async id => ({ id }),
	}));
	expect(await page.performCreateSession(draft)).toBe(scheduleId + ':2026-12-09');
	expect(created).toEqual([{
		id: scheduleId, schoolId: 'school', classGroupId: 'class', scheduleKind: 'lesson', title: 'Geometry', isRecurring: false,
		specificDate: '2026-12-09', startTime: '08:00', endTime: '09:00', classSubjectId: 'math', dayOfWeek: null, createdAt: new Date(port.now()).toISOString(),
	}]);
	expect(effects).toEqual(['planning']);
	page.dispose();
});

test('validation stops a missing subject and failed materialization cleans up only a newly created schedule', async () => {
	const { port, effects } = environment();
	const removed: string[] = [];
	const page = new PlanningTimetableState(fakePort<PlanningActions>({
		...port, create: async () => {}, remove: async id => removed.push(id), materialize: async () => { throw new Error('failure'); },
	}));
	expect(await page.performCreateSession({ ...draft, classSubjectId: undefined })).toBeNull();
	expect(effects).toEqual(['planning.createSubjectRequired']);
	expect(await page.performCreateSession(draft)).toBeNull();
	expect(await page.performCreateSession({ ...draft, scheduleId: 'existing' })).toBeNull();
	expect(removed).toEqual(['sched-' + port.now().toString(36)]);
	page.dispose();
});

test('a repeated submit cannot create another schedule and a late result cannot open a lesson for a different actor', async () => {
	const { port, scope, effects } = environment();
	const wait = deferred<void>();
	let creates = 0;
	const page = new PlanningTimetableState(fakePort<PlanningActions>({
		...port, create: () => { creates++; return wait.promise; },
	}));
	const result = page.performCreateSession(draft);
	expect(await page.performCreateSession(draft)).toBeNull();
	scope.actor = 'other';
	wait.resolve();
	expect(await result).toBeNull();
	expect(creates).toBe(1);
	expect(effects).toEqual([]);
	page.dispose();
});

test('failed rescheduling keeps the pending slot and a successful retry closes it', async () => {
	const { port } = environment();
	const page = new PlanningTimetableState(fakePort<PlanningActions>(port));
	page.queueReschedule(event, { day: 'Wed', dayOfWeek: 'wednesday', startTime: '08:00', endTime: '09:00', startsAt: new Date(event.startsAt), endsAt: new Date(event.endsAt) });
	await expect(page.confirmReschedule(async () => { throw new Error('offline'); })).rejects.toThrow('offline');
	expect(page.confirmBusy).toBe(false);
	expect(page.confirmOpen).toBe(true);
	await page.confirmReschedule(async input => input.sessionId === 'lesson' && input.day === 'Wed');
	expect(page.confirmOpen).toBe(false);
	expect(page.pendingReschedule).toBeNull();
	page.dispose();
});

function timetable(extra: Partial<TimetablePort>) {
	const { scope, port } = environment();
	const page = new TimetablePageState(() => new URL('https://app.test/classes/class/timetable/lesson/details'), () => scope.classId, fakePort<TimetablePort>({
		identity: port.identity, ready: () => true, versions: () => {
			let stale = true;
			return { capture: () => new Map(), markLoaded() { stale = false; }, hasLoaded: () => true, isStale: () => stale };
		},
		calendar: async fallback => fallback, ...extra,
	}));
	return { page, scope };
}

test('navigation while opening the new lesson shares the pending refresh and keeps the session selected', async () => {
	const rows = deferred<ReturnType<typeof emptyTimetableSlice>>();
	const signals: AbortSignal[] = [];
	let revision = 0;
	let loaded = -1;
	const { page } = timetable({
		versions: () => ({
			capture: () => new Map([['planning' as const, revision]]),
			markLoaded: snapshot => { loaded = snapshot?.get('planning') ?? -1; },
			hasLoaded: () => loaded >= 0,
			isStale: () => revision !== loaded,
		}),
		load: async (_, signal) => {
			signals.push(signal!);
			return rows.promise;
		},
	});
	page.seed('class', emptyTimetableSlice('class'));
	revision++;
	const opening = page.refresh().then(() => page.selected?.id);
	const navigation = page.invalidateIfStale();
	rows.resolve({ ...emptyTimetableSlice('class'), events: [event] });
	expect(await opening).toBe(event.id);
	await navigation;
	expect(signals).toHaveLength(1);
	expect(signals[0]?.aborted).toBe(false);
	page.dispose();
});

test('a newer timetable refresh cancels its predecessor and old class data is hidden immediately after a scope switch', async () => {
	const first = deferred<ReturnType<typeof emptyTimetableSlice>>();
	const signals: AbortSignal[] = [];
	const { page, scope } = timetable({ load: async (id, signal) => {
		signals.push(signal!);
		return signals.length === 1 ? first.promise : { ...emptyTimetableSlice(id), events: [event] };
	} });
	const old = page.refresh();
	await page.refresh();
	expect(signals[0]?.aborted).toBe(true);
	first.resolve(emptyTimetableSlice('class'));
	await old;
	expect(page.selected?.id).toBe('lesson');
	scope.actor = 'other';
	expect(page.events).toHaveLength(0);
	page.dispose();
});

test('cancellation rolls back the selected session on rejection', async () => {
	const { page } = timetable({ cancel: async (_, options) => {
		options?.apply?.();
		expect(page.selected?.status).toBe('cancelled');
		options?.rollback?.();
		return false;
	} });
	page.seed('class', { events: [event] });
	expect(await page.performCancelPlanningEvent(event)).toBe(false);
	expect(page.selected?.status).toBe('pending');
	page.dispose();
});

const entry: LogbookSave = { sessionId: 'lesson', requestId: 'r', expectedVersion: 3, sessionNote: 'Notes', progress: [{ matterId: 'angles', completed: true }] };
function logbook(extra: Partial<LogbookPort>) {
	const { effects, port, scope } = environment();
	const page = new SessionLogbookTabState(() => ({ ...scope, selectedSession: () => event, events: [event] }), fakePort<LogbookPort>({ ...port, ...extra }));
	page.seed('lesson', { classGroupId: 'class', classSubjectId: 'math', date: '2026-12-07', subjectMatters: [] });
	return { page, effects, scope };
}

test('new log entry, correction request, revision and validation are distinct commands with the original request revisions', async () => {
	const calls: unknown[] = [];
	const { page } = logbook({
		save: async input => calls.push(['save', input]),
		requestCorrection: async input => calls.push(['request',input]),
		reviseCorrection: async input => calls.push(['revise',input]),
		validate: async input => calls.push(['validate',input]),
	});
	expect(await page.saveLogbook(entry)).toBe(true);
	expect(await page.saveLogbook({ ...entry, reason: 'fix' })).toBe(true);
	expect(await page.saveLogbook({ ...entry, reason: 'fix', correctionId: 'c' })).toBe(true);
	expect(await page.validateLogbook(['lesson'])).toBe(true);
	const body = { requestId: 'r', expectedVersion: 3, proposal: { workflow: 'logbook', formatVersion: 2, targetId: 'lesson', sessionNote: 'Notes', progress: entry.progress } };
	expect(calls).toEqual([['save',body],['request',{ ...body,reason:'fix' }],['revise',{ ...body,reason:'fix',correctionId:'c' }],['validate',{requestId:testClock().id(), lessonSessionIds:['lesson']}]]);
	page.clear();
});

test('the previous logbook cannot update or report success after leaving a session', async () => {
	const request = deferred<void>();
	const { page, effects, scope } = logbook({ save: () => request.promise });
	const save = page.saveLogbook(entry);
	expect(await page.saveLogbook(entry)).toBe(false);
	scope.selectedId = 'other';
	request.resolve();
	expect(await save).toBe(false);
	expect(effects).toEqual([]);
	expect(page.detailFor('lesson')).toBeUndefined();
	page.clear();
});
