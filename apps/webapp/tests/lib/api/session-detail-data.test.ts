import type { Student } from '$lib/types/school';
import { buildSessionDetail, buildSessionSubjectMatters, loadPlanningOccurrenceDetail } from '$lib/api/session-detail-data';
import { lessonSession } from '$tests/support/openapi-fixtures';
import { describe, expect, it } from 'bun:test';

const students: Student[] = [{
	id: 'stu-1',
	classId: '6a',
	name: 'Alice Martin',
	initials: 'AM',
	email: 'alice@school.edu',
	birthdate: '2012-01-01',
	guardian: 'Parent',
	attendance: 95,
	average: 14,
	status: 'active',
}];

describe('buildSessionDetail', () => {
	it('joins lesson session attendance, progress, and session note', () => {
		const classSubjectMattersRaw = [{
			id: 'csm-cs-6a-math',
			classSubjectId: 'cs-6a-math',
			subjectMatterId: 'sm-math',
			status: 'in_progress' as const,
			completedPercentage: 40,
		}];
		const subjectMattersRaw = [{
			id: 'sm-math',
			subjectId: 'subj-math',
			name: 'Core programme',
			description: 'Algebra fundamentals',
			sequenceOrder: 1,
			estimatedHours: 5,
		}];
		const progressRaw = [{
			id: 'csp-1',
			classSubjectMatterId: 'csm-cs-6a-math',
			lessonSessionId: 'ls-att-today-6a',
			completed: false,
			notes: 'Add fractions',
		}];

		const detail = buildSessionDetail({
			session: lessonSession({
				id: 'ls-att-today-6a',
				classGroupId: '6a',
				classSubjectId: 'cs-6a-math',
				scheduleId: 'sched-1',
				displayLabel: 'Math',
				sessionNote: 'Lesson content',
			}),
			students,
			attendanceRaw: [{
				id: 'att-1',
				studentId: 'stu-1',
				status: 'present',
			}],
			classSubjectMattersRaw,
			subjectMattersRaw,
			progressRaw,
		});

		expect(detail.attendance).toHaveLength(1);
		expect(detail.attendance[0]).toMatchObject({
			studentId: 'stu-1',
			status: 'present',
		});
		expect(detail.subjectMatters).toEqual([{
			id: 'csm-cs-6a-math',
			name: 'Core programme',
			sequenceOrder: 1,
			status: 'in_progress',
			completedPercentage: 40,
		}]);
		expect(detail.logbook).toMatchObject({
			id: 'ls-att-today-6a',
			content: 'Lesson content',
		});
	});

	it('sorts subject matters by sequence order', () => {
		const matters = buildSessionSubjectMatters(
			[
				{ id: 'csm-2', classSubjectId: 'cs-1', subjectMatterId: 'sm-2', status: 'not_started', completedPercentage: 0 },
				{ id: 'csm-1', classSubjectId: 'cs-1', subjectMatterId: 'sm-1', status: 'in_progress', completedPercentage: 25 },
			],
			[
				{ id: 'sm-2', subjectId: 'subj-1', name: 'Geometry', sequenceOrder: 2 },
				{ id: 'sm-1', subjectId: 'subj-1', name: 'Fractions', sequenceOrder: 1 },
			],
		);

		expect(matters.map(entry => entry.name)).toEqual(['Fractions', 'Geometry']);
	});
});

it('occurrence reads distinguish missing records from denied and failed requests', async () => {
	const { ApiError } = await import('@maya-invest/edaya-api-client');
	for (const kind of ['lesson', 'assessment'] as const) {
		for (const code of [403, 404, 503]) {
			const error = new ApiError(code, {});
			const entity = { get: async () => { throw error; } };
			const client = { entities: { lessonSessions: entity, assessments: entity } } as unknown as Parameters<typeof loadPlanningOccurrenceDetail>[0];
			const result = loadPlanningOccurrenceDetail(client, { id: 'missing', kind });
			if (code === 404)
				expect(await result).toBeNull();
			else await expect(result).rejects.toBe(error);
		}
	}
});

function pastOccurrence(status: 'submitted' | 'draft' | 'empty', snapshot?: string[]) {
	const mark = { studentId: 'past', status: 'late' };
	const entity = { id: 'item', classGroupId: 'class', classSubjectId: 'subject', startsAt: '2025-10-02T09:00:00Z' };
	return {
		queries: { getClassSubjectRoster: async () => ({ basis: 'unavailable', students: [], count: null }) },
		entities: {
			lessonSessions: { get: async () => entity },
			assessments: { get: async () => entity },
			attendanceSheets: { list: async () => status === 'empty' ? [] : [{ status, rosterStudentIds: snapshot, draftEntries: status === 'draft' ? [mark] : [] }] },
			attendance: { list: async () => status === 'submitted' ? [{ ...mark, id: 'saved' }] : [] },
			students: { list: async (query: { id: { $in: string[] } }) => query.id.$in.includes('past') ? [{ id: 'past', firstName: 'Ali', lastName: 'Test' }] : [] },
		},
	} as unknown as Parameters<typeof loadPlanningOccurrenceDetail>[0];
}

it('shows saved lesson records and drafts when historical enrollment is unavailable', async () => {
	for (const status of ['submitted', 'draft'] as const) {
		const detail = await loadPlanningOccurrenceDetail(pastOccurrence(status), { kind: 'lesson', id: 'item' }, { attendanceOnly: true });
		expect(detail?.attendance).toMatchObject([{ studentId: 'past', studentName: 'Ali Test', status: 'late', attendanceId: status === 'submitted' ? 'saved' : undefined }]);
		expect(detail?.rosterUnavailable).toBe(true);
	}
});

it('distinguishes an unavailable historical list from zero students for lessons and independent assessments', async () => {
	for (const kind of ['lesson', 'assessment'] as const) {
		const detail = await loadPlanningOccurrenceDetail(pastOccurrence('empty'), { kind, id: 'item' }, { attendanceOnly: true });
		expect(detail?.attendance).toEqual([]);
		expect(detail?.rosterUnavailable).toBe(true);
	}
});

it('reads submitted membership and preserves saved marks when profiles move or are restricted', async () => {
	const { ApiError } = await import('@maya-invest/edaya-api-client');
	const client = pastOccurrence('submitted', ['past']);
	const read = () => loadPlanningOccurrenceDetail(client, { kind: 'lesson', id: 'item' }, { attendanceOnly: true });
	expect(await read()).toMatchObject({ rosterUnavailable: false, attendance: [{ studentName: 'Ali Test', attendanceId: 'saved', status: 'late' }] });
	for (const denied of [false, true]) {
		client.entities.students.list = async () => {
			if (denied)
				throw new ApiError(403, {});
			return [];
		};
		expect(await read()).toMatchObject({ rosterUnavailable: true, attendance: [{ studentId: 'past', studentName: '', attendanceId: 'saved', status: 'late' }] });
	}
	const error = new ApiError(403, {});
	client.entities.attendance.list = async () => { throw error; };
	await expect(read()).rejects.toBe(error);
});

it('does not equate a missing assessment profile with an empty roster', async () => {
	const client = pastOccurrence('empty');
	Object.assign(client.queries, { getClassSubjectRoster: async () => ({ basis: 'current', students: [{ id: 'missing' }] }) });
	const detail = await loadPlanningOccurrenceDetail(client, { kind: 'assessment', id: 'item' });
	expect(detail?.rosterUnavailable).toBe(true);
});

it('loads names for off-roster marks but never turns the combined list into an editable roll call', async () => {
	const client = pastOccurrence('submitted', ['past']);
	Object.assign(client.queries, { getClassSubjectRoster: async () => ({ basis: 'current', students: [{ id: 'today' }] }) });
	Object.assign(client.entities.students, { list: async (query: { id: { $in: string[] } }) =>
		query.id.$in.map(id => ({ id, firstName: id, lastName: 'Test' })) });
	const detail = await loadPlanningOccurrenceDetail(client, { kind: 'lesson', id: 'item' }, { attendanceOnly: true });
	expect(detail?.rosterUnavailable).toBe(true);
	expect(detail?.attendance).toContainEqual(expect.objectContaining({ studentName: 'past Test', status: 'late' }));
});
