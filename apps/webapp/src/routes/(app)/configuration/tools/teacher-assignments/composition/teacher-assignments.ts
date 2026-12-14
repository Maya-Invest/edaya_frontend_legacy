import type { TeacherAssignmentsPort } from '../application/teacher-assignments';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadClassSubjectsByIds } from '$lib/api/subjects-data';
import { assignTeacherCommand } from '$lib/api/teacher-assignment-command';
import { fetchTeacherAssignmentsHubData } from '$lib/api/teacher-assignments-hub-data';
import { appGoto } from '$lib/navigation/app-navigation';
import { runTeacherRouteMutation } from '../../../../school/teachers/lib/teacher-route-mutation';
import { createTeacherAssignmentActions } from '../application/actions';
import { querySchoolTeacherAssignmentsPage } from '../lib/teacher-assignments-queries';

export function composeTeacherAssignments(): TeacherAssignmentsPort {
	return {
		navigate: appGoto,
		listClassSubjects: (...args) => getBrowserSchoolClient().entities.classSubjects.list(...args),
		listSubjects: (...args) => getBrowserSchoolClient().entities.subjects.list(...args),
		loadClassSubjectsByIds: (...args) => loadClassSubjectsByIds(getBrowserSchoolClient(), ...args),
		fetchTeacherAssignmentsHubData: (...args) => fetchTeacherAssignmentsHubData(getBrowserSchoolClient(), ...args),
		...createTeacherAssignmentActions({
			assign: row => getBrowserSchoolClient().commands.assignTeacher(assignTeacherCommand(row)),
			remove: teacherAssignmentId => getBrowserSchoolClient().commands.removeTeacherAssignment({ teacherAssignmentId }),
			mutate: runTeacherRouteMutation,
		}),
		querySchoolTeacherAssignmentsPage: (...args) => querySchoolTeacherAssignmentsPage(getBrowserSchoolClient, ...args),
	};
}
