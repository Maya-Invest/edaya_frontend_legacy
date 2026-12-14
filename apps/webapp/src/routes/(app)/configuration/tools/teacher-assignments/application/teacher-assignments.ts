import type { loadClassSubjectsByIds } from '$lib/api/subjects-data';
import type { fetchTeacherAssignmentsHubData } from '$lib/api/teacher-assignments-hub-data';
import type { BoundOperation, SchoolEntity } from '$lib/application/school-operations';
import type { querySchoolTeacherAssignmentsPage } from '../lib/teacher-assignments-queries';
import type { createTeacherAssignmentActions } from './actions';

export interface TeacherAssignmentsPort extends ReturnType<typeof createTeacherAssignmentActions> {
	navigate: (href: string, options: { replaceState: boolean; keepFocus: boolean; noScroll: boolean }) => void;
	listClassSubjects: SchoolEntity<'classSubjects', 'list'>;
	listSubjects: SchoolEntity<'subjects', 'list'>;
	loadClassSubjectsByIds: BoundOperation<typeof loadClassSubjectsByIds>;
	fetchTeacherAssignmentsHubData: BoundOperation<typeof fetchTeacherAssignmentsHubData>;
	querySchoolTeacherAssignmentsPage: BoundOperation<typeof querySchoolTeacherAssignmentsPage>;
}
