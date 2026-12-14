import type { SubjectStudentsPort } from '../application/subject-students';
import { getBrowserSchoolClient } from '$lib/api/school-client';

export function composeSubjectStudents(): SubjectStudentsPort {
	return {
		getClassSubjectRoster: (...args) => getBrowserSchoolClient().queries.getClassSubjectRoster(...args),
		listEnrollments: (...args) => getBrowserSchoolClient().entities.enrollments.list(...args),
		listStudents: (...args) => getBrowserSchoolClient().entities.students.list(...args),
		now: () => new Date().toISOString(),
	};
}
