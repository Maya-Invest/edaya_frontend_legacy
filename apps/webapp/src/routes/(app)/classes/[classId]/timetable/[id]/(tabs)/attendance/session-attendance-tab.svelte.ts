import type { PlanningEvent, PlanningEventKind } from '$lib/types/school';
import type { SessionAttendanceRow, SessionAttendanceStatus, SessionDetail } from '$lib/types/session-detail';
import type { PageQueryRequest } from '../../../lib/timetable-page-status';
import type { TimetablePageState } from '../../../timetable-page.svelte';
import type { LessonAttendancePort } from './application/lesson';
import { AttendanceEdits } from '$lib/application/attendance';
import { getContext, setContext } from 'svelte';
import {
	sessionDetailIdFromUrl,
	timetableClassIdFromUrl,
} from '../../../lib/timetable-helpers';
import { resolveTimetablePageLoad } from '../../../lib/timetable-page-status';

const SESSION_ATTENDANCE_TAB_KEY = Symbol('session-attendance-tab');

export interface SessionAttendanceTabSlice {
	sessionId: string;
	attendance: SessionAttendanceRow[];
	rosterUnavailable: boolean;
}

export class SessionAttendanceTabState {
	slice = $state<SessionAttendanceTabSlice | null>(null);
	private readEpoch = 0;
	private readonly edits = new AttendanceEdits();
	private rosterRead?: AbortController;

	constructor(private readonly getPage: () => TimetablePageState, private readonly port: LessonAttendancePort) {}

	get scope() {
		return `${this.port.identity()}|${this.getPage().classId}`;
	}

	get dailyMode() {
		return this.port.mode(this.getPage().classId) === 'daily';
	}

	canRecord(sessionId: string, kind: PlanningEventKind = 'lesson') {
		const page = this.getPage();
		const session = page.selectedSession(page.classId, sessionId);
		// Attendance is taken per lesson; assessments no longer have a call of their own.
		return !!session && session.classId === page.classId && session.kind === kind && kind === 'lesson'
			&& this.port.mode(page.classId) === 'session'
			&& this.port.canRecord(page.classId);
	}

	async loadRoster(session: PlanningEvent) {
		if (!this.canRecord(session.id, session.kind))
			throw this.port.failure(403);
		const scope = this.scope;
		const epoch = ++this.readEpoch;
		this.rosterRead?.abort();
		const controller = this.rosterRead = new AbortController();
		const detail = await this.port.read(session, controller.signal);
		if (scope !== this.scope || epoch !== this.readEpoch || !this.canRecord(session.id, session.kind) || !detail || detail.classGroupId !== this.getPage().classId)
			return null;
		this.seed(session.id, detail);
		return detail.rosterUnavailable ? null : detail.attendance;
	}

	clear() {
		this.readEpoch += 1;
		this.rosterRead?.abort();
		this.edits.reset();
		this.slice = null;
	}

	seed(sessionId: string, { attendance, rosterUnavailable = false }: Pick<SessionDetail, 'attendance' | 'rosterUnavailable'>) {
		this.readEpoch += 1;
		this.rosterRead?.abort();
		this.edits.reset();
		this.slice = { sessionId, attendance, rosterUnavailable };
	}

	rosterUnavailableFor(sessionId: string) {
		return this.slice?.sessionId === sessionId && this.slice.rosterUnavailable;
	}

	attendanceFor(sessionId: string): SessionAttendanceRow[] {
		return this.slice?.sessionId === sessionId ? this.slice.attendance : [];
	}

	patchAttendance(sessionId: string, studentId: string, patch: Partial<SessionAttendanceRow>) {
		if (this.slice?.sessionId !== sessionId) {
			return;
		}
		this.slice = {
			...this.slice,
			attendance: this.slice.attendance.map(row =>
				row.studentId === studentId ? { ...row, ...patch } : row,
			),
		};
	}

	replaceAttendance(sessionId: string, attendance: SessionAttendanceRow[]) {
		if (this.slice?.sessionId !== sessionId) {
			return;
		}
		this.slice = { ...this.slice, attendance };
	}

	query() {
		return (url: URL, request?: PageQueryRequest) => resolveTimetablePageLoad(url, {
			empty: () => ({}),
			load: async (signal) => {
				const sessionId = sessionDetailIdFromUrl(url);
				const classId = timetableClassIdFromUrl(url);
				if (!sessionId || !classId) {
					return {};
				}

				const page = this.getPage();
				const session = page.selectedSession(classId, sessionId)
					?? page.events.find(event => event.id === sessionId);
				if (!session) {
					return {};
				}

				const epoch = ++this.readEpoch;
				const scope = this.scope;
				const detail = await this.port.read({ id: session.id, kind: session.kind }, signal);
				signal.throwIfAborted();
				if (epoch !== this.readEpoch || scope !== this.scope)
					return {};
				if (!detail || detail.classGroupId !== classId)
					throw this.port.failure(404);
				this.seed(sessionId, detail);
				return {};
			},
			hasItems: () => true,
			errorMessage: 'Unable to load session attendance.',
		}, request);
	}

	async recordStudentAttendance(input: {
		sessionId: string;
		kind?: PlanningEventKind;
		studentId: string;
		status: SessionAttendanceStatus;
		attendanceId?: string;
		successMessage?: string;
	}): Promise<boolean> {
		return this.save(input.sessionId, input.kind ?? 'lesson', { [input.studentId]: input.status }, input.successMessage);
	}

	async recordBulkAttendance(input: {
		sessionId: string;
		attendanceByStudent: Record<string, SessionAttendanceStatus>;
		successMessage?: string;
	}): Promise<boolean> {
		return this.save(input.sessionId, 'lesson', input.attendanceByStudent, input.successMessage);
	}

	private save(sessionId: string, kind: PlanningEventKind, marks: Record<string, SessionAttendanceStatus>, successMessage?: string) {
		const scope = this.scope;
		return this.edits.save(this.port, {
			occurrence: { kind: 'lesson', lessonSessionId: sessionId },
			marks,
			rows: this.attendanceFor(sessionId),
			current: () => this.scope === scope && this.canRecord(sessionId, kind) && !this.rosterUnavailableFor(sessionId),
			successMessage,
			versionKeys: ['planning'],
			patch: (changes) => {
				this.replaceAttendance(sessionId, this.attendanceFor(sessionId).map(row =>
					changes.has(row.studentId) ? { ...row, status: changes.get(row.studentId) } : row,
				));
			},
		});
	}
}

export function setSessionAttendanceTabState(state: SessionAttendanceTabState) {
	setContext(SESSION_ATTENDANCE_TAB_KEY, state);
}

export function getSessionAttendanceTabState() {
	return getContext<SessionAttendanceTabState>(SESSION_ATTENDANCE_TAB_KEY);
}
