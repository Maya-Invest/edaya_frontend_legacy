import type { AttendanceReviewPort, AttendanceWriter, StudentAttendancePort } from '$lib/application/attendance';
import { recordAttendanceMarks } from '$lib/api/attendance-call';
import { runRouteMutation } from '$lib/api/mutations/route-mutation';
import { getBrowserSchoolClient, routeReadClient } from '$lib/api/school-client';
import { hasPermission } from '$lib/permissions';
import { schoolScopeIdentity } from './school-scope';

export const attendanceWriter: AttendanceWriter = {
	identity: schoolScopeIdentity,
	canRecord: classId => hasPermission('ATTENDANCE_RECORD', { classId }),
	mutate: runRouteMutation,
	record: (occurrence, marks, options) => recordAttendanceMarks(getBrowserSchoolClient(), occurrence, marks, options),
};

export const attendanceReview: AttendanceReviewPort = {
	identity: schoolScopeIdentity,
	read: (id, signal) => routeReadClient(signal).entities.attendance.get(id),
	save: (input, current) => runRouteMutation({
		current,
		request: () => getBrowserSchoolClient().commands.reviewAttendanceJustification(input),
		versionKeys: ['attendance', 'students', 'planning'],
	}),
};

export const studentAttendance: StudentAttendancePort = {
	...attendanceWriter,
	read: (studentId, cursor, signal) => getBrowserSchoolClient().queries.getStudentAttendanceHistory({ studentId, cursor }, { signal }),
};
