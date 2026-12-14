import type { AttendanceWriter } from '$lib/application/attendance';
import type { ClassAttendanceMode, PlanningEvent } from '$lib/types/school';
import type { SessionDetail } from '$lib/types/session-detail';

export interface LessonAttendancePort extends AttendanceWriter {
	mode: (classId: string) => ClassAttendanceMode | undefined;
	read: (session: Pick<PlanningEvent, 'id' | 'kind'>, signal: AbortSignal) => Promise<SessionDetail | null>;
	failure: (status: 403 | 404) => Error;
}
