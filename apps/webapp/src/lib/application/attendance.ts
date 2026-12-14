import type { MutationOptions } from '$lib/api/mutations/execute-mutation';
import type { components } from '$lib/api/schema';
import type { SessionAttendanceRow } from '$lib/types/session-detail';

type Schema = components['schemas'];
type Call = Schema['AttendanceCallResponse'];

export type AttendanceMarkStatus = 'present' | 'absent' | 'late';

/** What an attendance call is attached to: one lesson, or one class on one calendar day (`YYYY-MM-DD`). */
export type AttendanceOccurrence
	= | { kind: 'lesson'; lessonSessionId: string }
		| { kind: 'daily'; classGroupId: string; date: string };

/** Sheet ids are deterministic: `lesson:<lessonSessionId>` and `daily:<classGroupId>:<YYYY-MM-DD>`. */
export function lessonAttendanceSheetId(lessonSessionId: string): string {
	return `lesson:${lessonSessionId}`;
}

/** The lesson a record belongs to, read from its sheet id; daily calls have none. */
export function lessonSessionIdOfSheet(sheetId: string): string | undefined {
	return sheetId.startsWith('lesson:') ? sheetId.slice('lesson:'.length) : undefined;
}

export function dailyAttendanceSheetId(classGroupId: string, date: string): string {
	return `daily:${classGroupId}:${date}`;
}

/** Justification commands still name the call the way records used to: a lesson id or a daily sheet id. */
export function justificationAnchor(sheetId: string): { lessonSessionId: string } | { attendanceId: string } {
	return sheetId.startsWith('lesson:')
		? { lessonSessionId: sheetId.slice('lesson:'.length) }
		: { attendanceId: sheetId };
}

export class AttendanceAlreadySubmittedError extends Error {
	constructor() {
		super('ATTENDANCE_ALREADY_SUBMITTED');
		this.name = 'AttendanceAlreadySubmittedError';
	}
}

export interface OfficialMark {
	id: string;
	studentId: string;
	status: AttendanceMarkStatus;
	workflowVersion: number;
}

export interface AttendancePort {
	read: (occurrence: AttendanceOccurrence) => Promise<Omit<Call, 'records'> & { records: OfficialMark[] }>;
	correct: (command: Schema['CorrectAttendanceMarkCommand']) => Promise<unknown>;
	draft: (command: Schema['SaveAttendanceDraftCommand']) => Promise<unknown>;
	submit: (command: Schema['SubmitAttendanceCommand']) => Promise<unknown>;
	nextId: () => string;
}

/**
 * Records marks on one attendance call with the shared commands.
 *
 * Before the call is submitted, the marks join its draft, and the call is submitted as soon as every pupil
 * on the roster has a mark. After submission, each changed mark is corrected one by one (`correctAttendanceMark`
 * needs the attendance validation permission; without it the server refuses and the caller shows the error).
 * `newCallOnly` refuses a call that was already submitted, for flows that create a call.
 */
export async function recordAttendance(
	port: AttendancePort,
	occurrence: AttendanceOccurrence,
	marks: Readonly<Record<string, AttendanceMarkStatus>>,
	options: { newCallOnly?: boolean; current?: () => boolean } = {},
): Promise<void> {
	const current = options.current ?? (() => true);
	if (!current())
		return;
	const call = await port.read(occurrence);
	if (!current())
		return;
	if (call.submitted) {
		if (options.newCallOnly)
			throw new AttendanceAlreadySubmittedError();
		const official = call.records;
		for (const [studentId, status] of Object.entries(marks)) {
			const mark = official.find(row => row.studentId === studentId);
			if (!mark)
				throw new Error('ATTENDANCE_STUDENT_NOT_ON_CALL');
			if (mark.status === status)
				continue;
			if (!current())
				return;
			await port.correct({ requestId: port.nextId(), recordId: mark.id, expectedVersion: mark.workflowVersion, status });
		}
		return;
	}
	const entries = new Map<string, AttendanceMarkStatus>(call.entries.map(entry => [entry.studentId, entry.status]));
	for (const [studentId, status] of Object.entries(marks))
		entries.set(studentId, status);
	const command = {
		requestId: port.nextId(),
		expectedVersion: call.version,
		occurrence,
		entries: [...entries].map(([studentId, status]) => ({ studentId, status })),
	};
	if (call.students.length > 0 && call.students.every(student => entries.has(student.id)))
		await port.submit(command);
	else
		await port.draft(command);
}

export interface AttendanceWriter {
	identity: () => string;
	canRecord: (classId: string) => boolean;
	record: (occurrence: AttendanceOccurrence, marks: Readonly<Record<string, AttendanceMarkStatus>>, options: { current: () => boolean; newCallOnly?: boolean }) => Promise<void>;
	mutate: <T>(options: MutationOptions<T>) => Promise<T | null>;
}

export interface AttendanceReviewPort {
	identity: () => string;
	read: (id: string, signal: AbortSignal) => Promise<Schema['Attendance']>;
	save: (input: Schema['ReviewAttendanceJustificationCommand'], current: () => boolean) => Promise<Schema['Attendance'] | null>;
}

export function reviewCommand({ studentId, sheetId }: Schema['Attendance'], decision: 'excused' | 'rejected', reason: string, notes: string): Schema['ReviewAttendanceJustificationCommand'] {
	return { studentId, ...justificationAnchor(sheetId), decision, reason: reason.trim(), notes: notes.trim() || null };
}

export interface StudentAttendancePort extends AttendanceWriter {
	read: (studentId: string, cursor: string | undefined, signal: AbortSignal) => Promise<Schema['StudentAttendanceHistoryPage']>;
}

/** A new read owns the rows. A failed edit can restore only its own marks in the original read. */
export class AttendanceEdits {
	private pending = new Set<string>();
	private generation = 0;

	reset() {
		this.generation++;
		this.pending.clear();
	}

	async save(writer: AttendanceWriter, edit: {
		occurrence: AttendanceOccurrence;
		marks: Record<string, AttendanceMarkStatus>;
		rows: SessionAttendanceRow[];
		current: () => boolean;
		patch: (changes: Map<string, AttendanceMarkStatus | undefined>) => void;
		successMessage?: string;
		versionKeys: MutationOptions<void>['versionKeys'];
	}) {
		const scope = writer.identity();
		const generation = this.generation;
		const current = () => generation === this.generation && scope === writer.identity() && edit.current();
		const marks = { ...edit.marks };
		const ids = Object.keys(marks);
		const keys = ids.map(id => JSON.stringify([generation, scope, edit.occurrence, id]));
		if (!current() || !ids.length || keys.some(key => this.pending.has(key)))
			return false;
		const previous = new Map(edit.rows.filter(row => Object.hasOwn(marks, row.studentId)).map(row => [row.studentId, row.status]));
		if (previous.size !== ids.length)
			return false;
		keys.forEach(key => this.pending.add(key));
		try {
			const result = await writer.mutate({
				current,
				request: () => writer.record(edit.occurrence, marks, { current }),
				successMessage: edit.successMessage,
				versionKeys: edit.versionKeys,
				apply: () => edit.patch(new Map(Object.entries(marks))),
				rollback: () => edit.patch(previous),
			});
			return result !== null && current();
		}
		finally {
			keys.forEach(key => this.pending.delete(key));
		}
	}
}
