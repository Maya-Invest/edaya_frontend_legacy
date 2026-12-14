import type { LessonAttendancePort } from '../application/lesson';
import { academicContext } from '$lib/academic/context.svelte';
import { routeReadClient } from '$lib/api/school-client';
import { loadPlanningOccurrenceDetail } from '$lib/api/session-detail-data';
import { attendanceWriter } from '$lib/composition/attendance';
import { ApiError } from '@maya-invest/edaya-api-client';

export const lessonAttendance: LessonAttendancePort = {
	...attendanceWriter,
	mode: id => academicContext.classes.find(row => row.id === id)?.attendanceMode,
	read: (session, signal) => loadPlanningOccurrenceDetail(routeReadClient(signal), session, { attendanceOnly: true }),
	failure: status => new ApiError(status, {}),
};
