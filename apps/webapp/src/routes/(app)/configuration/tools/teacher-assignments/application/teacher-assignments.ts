import type { loadClassSubjectsByIds } from '$lib/api/subjects-data';
import type { fetchTeacherAssignmentsHubData } from '$lib/api/teacher-assignments-hub-data';
import type { BoundOperation, SchoolEntity } from '$lib/application/school-operations';
import type { deleteTeacherAssignmentOnHub, saveTeacherAssignmentOnHub } from '../lib/teacher-assignments-mutations';
import type { querySchoolTeacherAssignmentsPage } from '../lib/teacher-assignments-queries';

export interface TeacherAssignmentsPort {
	listClassSubjects: SchoolEntity<'classSubjects', 'list'>;
	listSubjects: SchoolEntity<'subjects', 'list'>;
	loadClassSubjectsByIds: BoundOperation<typeof loadClassSubjectsByIds>;
	fetchTeacherAssignmentsHubData: BoundOperation<typeof fetchTeacherAssignmentsHubData>;
	deleteTeacherAssignmentOnHub: typeof deleteTeacherAssignmentOnHub;
	saveTeacherAssignmentOnHub: typeof saveTeacherAssignmentOnHub;
	querySchoolTeacherAssignmentsPage: typeof querySchoolTeacherAssignmentsPage;
}
