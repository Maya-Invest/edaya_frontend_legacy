import type { requestDocumentIssuanceMutation } from '$lib/api/mutations/documents.mutations';
import type { AttendanceWriter } from '$lib/application/attendance';
import type { createUrlSyncedModals } from '$lib/modal/modal-state.svelte';
import type { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import type { AttendanceDay, ClassNode } from '$lib/types/school';
import type { SessionAttendanceRow, SessionAttendanceStatus, SessionDetail } from '$lib/types/session-detail';
import { dailyAttendanceSheetId } from '$lib/application/attendance';
import { completeRollCall, validRollCallDate } from '../lib/roll-call';

export interface AttendanceDirectory extends AttendanceWriter {
	classFor: (id: string) => ClassNode | undefined;
	timeZone: (schoolId?: string) => string;
	today: (timeZone: string) => string;
	roster: (classId: string, signal: AbortSignal) => Promise<SessionAttendanceRow[]>;
	duplicate: (classId: string, date: string, signal: AbortSignal) => Promise<AttendanceDay | undefined>;
	days: (classId: string, signal?: AbortSignal) => Promise<{ attendanceDays: AttendanceDay[] }>;
	detail: (id: string, signal: AbortSignal) => Promise<SessionDetail | null>;
	documentRequest: typeof requestDocumentIssuanceMutation;
	loadError: (error: unknown) => 'denied' | 'unavailable' | 'error';
	translate: (key: string) => string;
	error: (message: string) => void;
	replaceHref: (href: string) => void;
	createModals: typeof createUrlSyncedModals;
	versions: () => Pick<RouteVersionSnapshot, 'markLoaded' | 'isStale'>;
}

/** Freeze roster membership before the duplicate check. Draft entries from outside this roster are never sent by the form. */
export function prepareRollCall(classId: string, date: string, today: string, roster: SessionAttendanceRow[], marks: Record<string, SessionAttendanceStatus>, label: string) {
	if (!validRollCallDate(date, today) || !completeRollCall(roster, marks))
		return null;
	const day: AttendanceDay = {
		id: dailyAttendanceSheetId(classId, date),
		classId,
		date,
		label,
		totalStudents: roster.length,
		recordedCount: roster.length,
	};
	return { day, marks: Object.fromEntries(roster.map(row => [row.studentId, marks[row.studentId]])) };
}
