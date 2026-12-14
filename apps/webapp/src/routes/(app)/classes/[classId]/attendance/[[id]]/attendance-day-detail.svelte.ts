import type { PageQueryRequest } from '$lib/queries/page-status';
import type { AttendanceDay } from '$lib/types/school';
import type { SessionAttendanceRow, SessionAttendanceStatus } from '$lib/types/session-detail';
import type { AttendancePageState } from '../attendance-page.svelte';
import { AttendanceEdits } from '$lib/application/attendance';
import { resolvePageLoad } from '$lib/queries/page-status';
import { getContext, setContext } from 'svelte';
import {
	attendanceClassIdFromUrl,
	attendanceDayDetailIdFromUrl,
} from '../lib/attendance-helpers';

const ATTENDANCE_DAY_DETAIL_KEY = Symbol('attendance-day-detail');

export interface AttendanceDayDetailSlice {
	occurrenceId: string;
	attendance: SessionAttendanceRow[];
}

function emptySlice(occurrenceId: string): AttendanceDayDetailSlice {
	return { occurrenceId, attendance: [] };
}

export class AttendanceDayDetailState {
	slice = $state<AttendanceDayDetailSlice | null>(null);

	private readonly edits = new AttendanceEdits();
	private readEpoch = 0;

	constructor(private readonly getPage: () => AttendancePageState) {}

	clear() {
		this.readEpoch++;
		this.edits.reset();
		this.slice = null;
	}

	seed(occurrenceId: string, attendance: SessionAttendanceRow[]) {
		this.readEpoch++;
		this.edits.reset();
		if (!this.slice || this.slice.occurrenceId !== occurrenceId) {
			this.slice = { ...emptySlice(occurrenceId), attendance };
			return;
		}
		this.slice = { ...this.slice, attendance };
	}

	attendanceFor(occurrenceId: string): SessionAttendanceRow[] {
		return this.slice?.occurrenceId === occurrenceId ? this.slice.attendance : [];
	}

	patchAttendance(occurrenceId: string, studentId: string, patch: Partial<SessionAttendanceRow>) {
		if (this.slice?.occurrenceId !== occurrenceId) {
			return;
		}
		this.slice = {
			...this.slice,
			attendance: this.slice.attendance.map(row =>
				row.studentId === studentId ? { ...row, ...patch } : row,
			),
		};
	}

	replaceAttendance(occurrenceId: string, attendance: SessionAttendanceRow[]) {
		if (this.slice?.occurrenceId !== occurrenceId) {
			return;
		}
		this.slice = { ...this.slice, attendance };
	}

	private countRecorded(occurrenceId: string): number {
		return this.attendanceFor(occurrenceId).filter(row => row.status).length;
	}

	query() {
		return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
			empty: () => ({}),
			load: async (signal) => {
				const occurrenceId = attendanceDayDetailIdFromUrl(url);
				const classId = attendanceClassIdFromUrl(url);
				if (!occurrenceId || !classId) {
					return {};
				}

				const page = this.getPage();
				const day = page.selectedDay(classId, occurrenceId);
				if (!day) {
					return {};
				}

				const epoch = ++this.readEpoch;
				const scope = page.scope;
				const detail = await page.directory.detail(occurrenceId, signal);
				signal.throwIfAborted();
				if (detail && epoch === this.readEpoch && scope === page.scope) {
					this.seed(occurrenceId, detail.attendance);
				}
				return {};
			},
			hasItems: () => true,
			errorMessage: 'Unable to load attendance day detail.',
		}, request);
	}

	async recordStudentAttendance(input: {
		day: AttendanceDay;
		studentId: string;
		status: SessionAttendanceStatus;
		attendanceId?: string;
		successMessage?: string;
	}): Promise<boolean> {
		return this.save(input.day, { [input.studentId]: input.status }, input.successMessage);
	}

	async recordBulkAttendance(input: {
		day: AttendanceDay;
		attendanceByStudent: Record<string, SessionAttendanceStatus>;
		successMessage?: string;
	}): Promise<boolean> {
		return this.save(input.day, input.attendanceByStudent, input.successMessage ?? this.getPage().directory.translate('attendanceDay.bulkSuccess'));
	}

	private save(day: AttendanceDay, marks: Record<string, SessionAttendanceStatus>, successMessage?: string) {
		const page = this.getPage();
		return this.edits.save(page.directory, {
			occurrence: { kind: 'daily', classGroupId: day.classId, date: day.date },
			marks,
			rows: this.attendanceFor(day.id),
			current: () => day.classId === page.classId && page.directory.canRecord(day.classId),
			successMessage,
			versionKeys: ['attendance'],
			patch: (changes) => {
				this.replaceAttendance(day.id, this.attendanceFor(day.id).map(row =>
					changes.has(row.studentId) ? { ...row, status: changes.get(row.studentId) } : row,
				));
				page.patchAttendanceDay(day.id, { recordedCount: this.countRecorded(day.id) });
			},
		});
	}
}

export function setAttendanceDayDetailState(state: AttendanceDayDetailState) {
	setContext(ATTENDANCE_DAY_DETAIL_KEY, state);
}

export function getAttendanceDayDetailState() {
	return getContext<AttendanceDayDetailState>(ATTENDANCE_DAY_DETAIL_KEY);
}
