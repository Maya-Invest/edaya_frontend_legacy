import { academicContext } from '$lib/academic/context.svelte';
import { mutationErrorMessage } from '$lib/api/mutations/execute-mutation';
import { runRouteMutation } from '$lib/api/mutations/route-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { subjectEnrollmentService } from '$lib/application/subject-enrollment';
import { authSession } from '$lib/auth/session.svelte';
import { t } from '$lib/i18n';
import { hasPermission } from '$lib/permissions';
import { toast } from '$lib/toast.svelte';
import { get } from 'svelte/store';

export function composeSubjectEnrollment() {
	return subjectEnrollmentService({
		load: (studentId, academicYearId) => getBrowserSchoolClient().queries.getStudentSubjectEnrollments({ studentId, academicYearId }),
		submit: command => getBrowserSchoolClient().commands.manageStudentSubjectEnrollments(command),
		allowed: context => context.schoolId === authSession.schoolId && context.academicYearId === academicContext.yearId
			&& hasPermission('ENROLLMENT_MANAGE', { classId: context.classGroupId }),
		identity: () => JSON.stringify([authSession.subjectId, authSession.schoolId, academicContext.yearId]),
		now: () => new Date().toISOString(),
		requestId: () => crypto.randomUUID(),
		translate: key => get(t)(key),
		describe: error => mutationErrorMessage(error, undefined, get(t)),
		notifyError: message => toast.error(message),
		commit: runRouteMutation,
	});
}
