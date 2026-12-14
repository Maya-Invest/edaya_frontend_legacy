import type { EnrollmentDependencies } from '../application/enrollment';
import { academicContext } from '$lib/academic/context.svelte';
import { listAllEntityPages } from '$lib/api/entity-list-filters';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadStudentEnrollmentHistory } from '$lib/api/student-drawer-data';
import { authSession } from '$lib/auth/session.svelte';
import { hasPermission } from '$lib/permissions';
import { createEnrollmentService } from '../application/enrollment';
import { runStudentRouteMutation } from '../lib/student-route-mutation';

export function enrollmentDependencies(): EnrollmentDependencies {
	return {
		mutate: runStudentRouteMutation,
		scope: () => [academicContext.scopeGeneration, authSession.authUserId, authSession.userId, authSession.schoolId, academicContext.yearId, authSession.grants],
		context: academicContext,
		canRead: scope => hasPermission('ENROLLMENT_READ', scope),
		service: createEnrollmentService({
			placements: studentId => loadStudentEnrollmentHistory(getBrowserSchoolClient(), studentId),
			participation: input => getBrowserSchoolClient().queries.getStudentSubjectEnrollments(input),
			offerings: (classGroupId) => {
				const client = getBrowserSchoolClient();
				return listAllEntityPages(query => client.entities.classSubjects.list(query), { baseQuery: { classGroupId } });
			},
			enroll: input => getBrowserSchoolClient().commands.enrollStudent(input),
			transfer: input => getBrowserSchoolClient().commands.transferStudent(input),
			nextId: () => crypto.randomUUID(),
			now: () => new Date().toISOString(),
		}),
	};
}
