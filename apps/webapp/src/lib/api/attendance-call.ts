import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type { AttendanceMarkStatus, AttendanceOccurrence, OfficialMark } from '$lib/application/attendance';
import { recordAttendance } from '$lib/application/attendance';

export type { AttendanceMarkStatus, AttendanceOccurrence } from '$lib/application/attendance';
export { AttendanceAlreadySubmittedError, dailyAttendanceSheetId, justificationAnchor, lessonAttendanceSheetId, lessonSessionIdOfSheet } from '$lib/application/attendance';

/** The generated attendance call exposes official records as open objects. Narrow them once here. */
export function recordAttendanceMarks(
	client: ReturnType<typeof getBrowserSchoolClient>,
	occurrence: AttendanceOccurrence,
	marks: Readonly<Record<string, AttendanceMarkStatus>>,
	options: { newCallOnly?: boolean; current?: () => boolean } = {},
): Promise<void> {
	return recordAttendance({
		read: async (target) => {
			const call = await client.queries.getAttendanceCall({ occurrence: target });
			return { ...call, records: call.records as unknown as OfficialMark[] };
		},
		correct: command => client.commands.correctAttendanceMark(command),
		submit: command => client.commands.submitAttendance(command),
		draft: command => client.commands.saveAttendanceDraft(command),
		nextId: () => crypto.randomUUID(),
	}, occurrence, marks, options);
}
