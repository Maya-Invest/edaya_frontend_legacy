import type { EventPort, IncidentList } from '../../src/lib/application/incidents';
import type { Incident } from '../../src/lib/types/school';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { executeMutation } from '../../src/lib/api/mutations/execute-mutation';
import { eventService } from '../../src/lib/application/incidents';

const { EventsPageState } = await import('../../src/routes/(app)/school/events/events-page.svelte');

const input = { schoolId: 'school', studentId: 'child', kind: 'minor_infraction' as const, title: ' Lost book ', description: ' Near the classroom ' };
const incident: Incident = { id: 'case', summary: 'Lost book', kind: input.kind, category: 'Tardiness', severity: 'low', date: '2026-09-17', studentId: 'child', involvedStudentIds: ['child'], involvedCount: 1, status: 'open' };
const involvement = { id: 'link', studentId: input.studentId, incidentId: incident.id, role: 'subject' as const };
const resolution = { incidentId: incident.id, involvedStudents: [{ involvementId: involvement.id, studentId: input.studentId, role: involvement.role }] };

function setup(overrides: Partial<EventPort> = {}) {
	const clock = testClock();
	let scope = 'staff:school';
	const writes: unknown[] = [];
	const errors: string[] = [];
	const service = eventService(fakePort<EventPort>({
		identity: () => scope,
		id: () => 'one',
		requestId: clock.id,
		now: () => new Date(clock.now()).toISOString(),
		commit: options => executeMutation(options, {
			translate: key => key,
			bump: () => {},
			success: () => {},
			error: message => errors.push(message),
		}),
		record: async data => writes.push(data),
		involve: async data => writes.push(data),
		resolve: async data => writes.push(data),
		update: async data => writes.push(data),
		remove: async data => writes.push(data),
		involvements: async () => [involvement],
		sanctions: async () => [],
		read: async () => incident,
		list: async () => ({ incidents: [incident], students: [] }),
		lessons: async () => { throw new Error('Unexpected lessons'); },
		resolution: async () => { throw new Error('Unexpected resolution read'); },
		...overrides,
	}));
	const state = new EventsPageState(() => new URL('https://school.test/school/events/case'), { service, replace: () => {} });
	function switchActor() {
		scope = 'second:school';
	}
	return { state, service, writes, errors, switchActor };
}

test('creating an incident links the recorded identity and trims the command fields', async () => {
	const { state, writes } = setup();
	const pending = state.createIncident(input);
	expect(state.incidents[0]).toMatchObject({ status: 'open', summary: 'Lost book' });
	const id = await pending;
	expect(id).toBe('inc-child-one');
	expect(writes).toEqual([
		{ schoolId: input.schoolId, kind: input.kind, id, title: 'Lost book', description: 'Near the classroom', date: '2026-09-17', classGroupId: null, lessonSessionId: null, createdAt: '2026-09-17T12:00:00.000Z' },
		{ id: 'involv-inc-child-one-child', incidentId: id, studentId: 'child', role: 'subject', notes: null, createdAt: '2026-09-17T12:00:00.000Z' },
	]);
	state.dispose();
});

test('a rejected student link rolls back the optimistic incident without repeating the initial write', async () => {
	const { state, writes, errors } = setup({ involve: async () => {
		throw new Error('denied');
	} });
	expect(await state.createIncident(input)).toBeNull();
	expect(writes).toHaveLength(1);
	expect(errors).toHaveLength(1);
	expect(state.incidents).toEqual([]);
	state.dispose();
});

test('an actor change between commands prevents an involvement from being sent as the next actor', async () => {
	const pending = deferred<void>();
	const { state, writes, errors, switchActor } = setup({ record: () => pending.promise });
	const result = state.createIncident(input);
	switchActor();
	state.seed({ incidents: [], students: [] });
	pending.resolve();
	expect(await result).toBeNull();
	expect(writes).toEqual([]);
	expect(errors).toEqual([]);
	expect(state.incidents).toEqual([]);
	state.dispose();
});

test('a failed resolution, edit or deletion restores the previous record', async () => {
	const reject = async () => {
		throw new Error('conflict');
	};
	const { state } = setup({ resolve: reject, update: reject, remove: reject });
	await state.refreshSlice();
	const pending = state.resolveIncidentWithOutcomes(resolution);
	expect(state.selected?.status).toBe('resolved');
	expect(await pending).toBe(false);
	expect(state.selected?.status).toBe('open');
	expect(await state.updateIncident({ ...input, incidentId: incident.id, title: 'New' })).toBe(false);
	expect(state.selected).toEqual(incident);
	expect(await state.deleteIncident(incident.id)).toBe(false);
	expect(state.incidents).toEqual([incident]);
	state.dispose();
});

test('resolution preserves the existing involvement and the optional sanction dates', async () => {
	const { state, writes } = setup();
	await state.refreshSlice();
	expect(await state.resolveIncidentWithOutcomes({
		incidentId: incident.id,
		resolutionNotes: ' Found ',
		involvedStudents: [{ ...resolution.involvedStudents[0]!, disciplinaryActionId: 'reminder', sanctionStartsAt: '2026-09-17', sanctionNotes: ' Note ' }],
	})).toBe(true);
	expect(writes[0]).toMatchObject({
		incidentId: incident.id,
		resolutionNotes: 'Found',
		involvedStudents: [{ id: 'link', studentId: 'child', role: 'subject' }],
		sanctions: [{ id: 'sda-case-child-0', disciplinaryActionId: 'reminder', startsAt: '2026-09-17T00:00:00.000Z', notes: 'Note' }],
	});
	state.dispose();
});

test('a late list response and late detail cannot repopulate a disposed route', async () => {
	const list = deferred<IncidentList>();
	const detail = deferred<typeof involvement[]>();
	const { state } = setup({ list: () => list.promise, involvements: () => detail.promise });
	const loading = state.refreshSlice();
	const reading = state.refreshDetail(incident.id);
	expect(state.detailLoading).toBe(true);
	state.dispose();
	list.resolve({ incidents: [incident], students: [] });
	detail.resolve([involvement]);
	await Promise.all([loading, reading]);
	expect(state.incidents).toEqual([]);
	expect(state.involvements).toEqual([]);
	expect(state.detailLoading).toBe(false);
});

test('a later event refresh wins and another actor cannot receive a previous response', async () => {
	const first = deferred<IncidentList>();
	const second = deferred<IncidentList>();
	const next = deferred<IncidentList>();
	const responses = [first, second, next];
	const { state, switchActor } = setup({ list: () => responses.shift()!.promise });
	const stale = state.refreshSlice();
	const current = state.refreshSlice();
	second.resolve({ incidents: [incident], students: [] });
	await current;
	first.resolve({ incidents: [], students: [] });
	await stale;
	expect(state.incidents).toEqual([incident]);
	const pending = state.refreshSlice();
	switchActor();
	state.seed({ incidents: [], students: [] });
	next.resolve({ incidents: [incident], students: [] });
	await pending;
	expect(state.incidents).toEqual([]);
	state.dispose();
});

test('the student tab rolls back a rejected report and retains only the current student history', async () => {
	const { StudentIncidentsTabState } = await import('../../src/routes/(app)/school/students/[[id]]/(tabs)/incidents/student-incidents-tab.svelte');
	const pending = deferred<void>();
	const { service, state, errors } = setup({ record: () => pending.promise });
	const tab = new StudentIncidentsTabState(async () => {
		throw new Error('Unexpected document issuance');
	}, service);
	tab.seed(input.studentId, {});
	const creating = tab.recordIncident(input);
	expect(tab.slice?.incidents[0]?.summary).toBe('Lost book');
	pending.reject(new Error('denied'));
	expect(await creating).toBe(false);
	expect(errors).toHaveLength(1);
	expect(tab.slice?.incidents).toEqual([]);
	tab.seed('sibling', { incidents: [incident] });
	tab.clear();
	expect(tab.slice).toBeNull();
	state.dispose();
});
