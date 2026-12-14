import type { components } from '$lib/api/schema';
import type { StudentAttendancePort } from '$lib/application/attendance';
import type { HistoryScope } from '../../../lib/student-history-state.svelte';
import { getContext, setContext } from 'svelte';
import { StudentHistoryState } from '../../../lib/student-history-state.svelte';

export { summarizeStudentAttendanceHistory } from '../../../lib/student-attendance-history';

const STUDENT_ATTENDANCE_TAB_KEY = Symbol('student-attendance-tab');

export class StudentAttendanceTabState extends StudentHistoryState<components['schemas']['StudentAttendanceHistoryPage']> {
	private pending?: symbol;
	constructor(scope: HistoryScope, private readonly port: StudentAttendancePort) {
		super(scope, ({ studentId }, cursor, signal) => port.read(studentId, cursor, signal));
	}

	override clear() {
		super.clear();
		this.pending = undefined;
	}

	async recordAbsence(input: {
		studentId: string;
		classGroupId: string;
		date: string;
		status: 'absent' | 'late';
		successMessage?: string;
	}): Promise<boolean> {
		if (this.pending || (this.selection && this.selection.studentId !== input.studentId) || !this.port.canRecord(input.classGroupId))
			return false;
		const identity = this.port.identity();
		const token = this.pending = Symbol('student-absence');
		const current = () => this.pending === token && this.port.identity() === identity && this.port.canRecord(input.classGroupId);
		try {
			const result = await this.port.mutate({
				current,
				request: () => this.port.record(
					{ kind: 'daily', classGroupId: input.classGroupId, date: input.date },
					{ [input.studentId]: input.status },
					{ current },
				),
				successMessage: input.successMessage,
				versionKeys: ['students', 'attendance'],
			});
			return result !== null && current();
		}
		finally {
			if (this.pending === token)
				this.pending = undefined;
		}
	}
}

export function setStudentAttendanceTabState(state: StudentAttendanceTabState) {
	setContext(STUDENT_ATTENDANCE_TAB_KEY, state);
}

export function getStudentAttendanceTabState() {
	return getContext<StudentAttendanceTabState>(STUDENT_ATTENDANCE_TAB_KEY);
}
