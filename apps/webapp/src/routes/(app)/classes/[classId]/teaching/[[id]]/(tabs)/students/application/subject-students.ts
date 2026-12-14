import type { SchoolEntity, SchoolQuery } from '$lib/application/school-operations';
import type { EnrollmentEditorContext } from '$lib/subjects/enrollment-editor';
import { listAllEntityPages, listAllEntityPagesByIds } from '$lib/api/entity-list-filters';

export interface SubjectStudentsPort {
	getClassSubjectRoster: SchoolQuery<'getClassSubjectRoster'>;
	listEnrollments: SchoolEntity<'enrollments', 'list'>;
	listStudents: SchoolEntity<'students', 'list'>;
	now: () => string;
}

export async function subjectRosterCandidates(ports: SubjectStudentsPort, context: EnrollmentEditorContext) {
	const now = ports.now();
	const placements = await listAllEntityPages(query => ports.listEnrollments(query), {
		baseQuery: { classGroupId: context.classGroupId, academicYearId: context.academicYearId, status: 'active' },
	});
	const active = placements.filter(row => !row.endedAt || row.endedAt > now);
	const students = await listAllEntityPagesByIds(query => ports.listStudents(query), active.map(row => row.studentId));
	const byId = new Map(students.map(student => [student.id, student]));
	return active.map((placement) => {
		const student = byId.get(placement.studentId);
		return { id: placement.studentId, name: student ? `${student.lastName} ${student.firstName}` : placement.studentId, enrollmentId: placement.id };
	});
}
