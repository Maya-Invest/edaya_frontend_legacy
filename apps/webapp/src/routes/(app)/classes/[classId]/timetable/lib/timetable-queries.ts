import type { PageQueryRequest } from '$lib/queries/page-status';
import type { TimetablePageSlice } from './timetable-helpers';
import { academicContext } from '$lib/academic/context.svelte';
import { timetableQuery } from '$lib/api/performance';
import { academicYearPlanningRange, comparePlanningEvents, loadClassPlanning, mapHomeworkDuePlanningEvents, mapPlanningEvents } from '$lib/api/planning-data';
import { safeOptionalFetch } from '$lib/api/safe-entity-access';
import { loadClassSchedules, mapTimetableSchedules } from '$lib/api/schedule-data';
import { routeReadClient } from '$lib/api/school-client';
import { loadCalendarEvents, mapCalendarEvents } from '$lib/api/school-life-data';
import { loadClassSubjects, mapClassSubjects } from '$lib/api/subjects-data';
import { resolvePageLoad } from '$lib/queries/page-status';
import { emptyTimetableSlice } from './timetable-helpers';

export async function loadTimetableSlice(classId: string, signal?: AbortSignal): Promise<TimetablePageSlice> {
	if (!classId) {
		return emptyTimetableSlice(classId);
	}

	const periodId = academicContext.periodId;
	const schoolId = academicContext.schools[0]?.id ?? '';
	const client = routeReadClient(signal);
	const yearId = academicContext.yearId;
	const range = academicYearPlanningRange(academicContext.year);
	if (timetableQuery && yearId) {
		const data = await safeOptionalFetch(() => client.queries.getClassTimetableWorkspace({
			classGroupId: classId,
			academicYearId: yearId,
			periodId: periodId || undefined,
			...range,
		}, { signal }), null);
		if (data) {
			const lessonSessionsById = new Map(data.lessonSessionsRaw.map(row => [row.id, row]));
			const events = [
				...mapPlanningEvents(classId, { ...data, lessonSessionsById }),
				...mapHomeworkDuePlanningEvents(classId, { ...data, assessmentResultsRaw: [] }, range),
			].sort(comparePlanningEvents);
			return {
				classId,
				events,
				students: [],
				subjects: mapClassSubjects(classId, data),
				schedules: mapTimetableSchedules(classId, data.schedulesRaw, data.classSubjectsRaw, data.subjectsRaw),
				schoolYearEvents: mapCalendarEvents(data.calendarEventsRaw),
			};
		}
	}
	const [planning, schedules, subjects, schoolYearEvents] = await Promise.all([
		safeOptionalFetch(
			() => loadClassPlanning(client, classId, {
				periodId,
				range: academicYearPlanningRange(academicContext.year),
			}),
			[],
		),
		safeOptionalFetch(() => loadClassSchedules(client, classId), []),
		safeOptionalFetch(() => loadClassSubjects(client, classId), []),
		yearId
			? safeOptionalFetch(() => loadCalendarEvents(client, yearId, schoolId), [])
			: Promise.resolve([]),
	]);

	return {
		classId,
		events: planning,
		schedules,
		students: [],
		subjects,
		schoolYearEvents,
	};
}

export function queryTimetableListPage(classId: string) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyTimetableSlice(classId),
		waitForShell: 'academic',
		load: signal => loadTimetableSlice(classId, signal),
		hasItems: () => true,
	}, request);
}

export function attendanceMembership(classGroupId: string, signal: AbortSignal) {
	return routeReadClient(signal).queries.getClassRosterMemberIds({ classGroupId });
}
