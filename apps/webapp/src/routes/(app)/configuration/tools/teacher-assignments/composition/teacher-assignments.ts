import type { TeacherAssignmentsPort } from '../application/teacher-assignments';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadClassSubjectsByIds } from '$lib/api/subjects-data';
import { fetchTeacherAssignmentsHubData } from '$lib/api/teacher-assignments-hub-data';
import { deleteTeacherAssignmentOnHub, saveTeacherAssignmentOnHub } from '../lib/teacher-assignments-mutations';
import { querySchoolTeacherAssignmentsPage } from '../lib/teacher-assignments-queries';

export function composeTeacherAssignments(): TeacherAssignmentsPort {
	return {
		listClassSubjects: (...args) => getBrowserSchoolClient().entities.classSubjects.list(...args),
		listSubjects: (...args) => getBrowserSchoolClient().entities.subjects.list(...args),
		loadClassSubjectsByIds: (...args) => loadClassSubjectsByIds(getBrowserSchoolClient(), ...args),
		fetchTeacherAssignmentsHubData: (...args) => fetchTeacherAssignmentsHubData(getBrowserSchoolClient(), ...args),
		deleteTeacherAssignmentOnHub,
		saveTeacherAssignmentOnHub,
		querySchoolTeacherAssignmentsPage,
	};
}
