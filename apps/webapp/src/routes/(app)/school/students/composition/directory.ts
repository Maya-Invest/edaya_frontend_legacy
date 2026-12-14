import type { ClassDirectory, StudentDirectory } from '../application/directory';
import { academicContext } from '$lib/academic/context.svelte';
import { ApiError } from '$lib/api/http';
import { requestDocumentIssuanceBatchMutation, requestDocumentIssuanceMutation } from '$lib/api/mutations/documents.mutations';
import { fetchStudentById } from '$lib/api/people-data';
import { safeOptionalEntityList } from '$lib/api/safe-entity-access';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { dateInputToIso } from '$lib/date/format';
import { appGoto } from '$lib/navigation/app-navigation';
import { humanCreationInput, studentIdentityPayload } from '$lib/people-profile-fields';
import { createRegistration } from '../application/registration';
import { readDirectoryPage } from '../lib/directory-page';
import { runStudentRouteMutation } from '../lib/student-route-mutation';

export function studentDirectory(source: 'school' | 'class'): StudentDirectory {
	const register = createRegistration({
		creation: humanCreationInput,
		identity: studentIdentityPayload,
		date: dateInputToIso,
		now: () => new Date().toISOString(),
		register: command => getBrowserSchoolClient().commands.registerStudent(command),
		enroll: command => getBrowserSchoolClient().commands.enrollStudent(command),
	}, source);

	return {
		context: academicContext,
		schoolId: () => authSession.schoolId,
		scope: () => [authSession.authUserId, authSession.userId, authSession.schoolId, academicContext.yearId, academicContext.scopeGeneration, authSession.grants],
		page: (query, offset, limit, signal) => readDirectoryPage(getBrowserSchoolClient(), query, offset, limit, signal),
		student: (id, scope, signal) => fetchStudentById(getBrowserSchoolClient(), id, scope, signal),
		photos: studentId => safeOptionalEntityList(() =>
			getBrowserSchoolClient().entities.studentPhotoSubmissions.list({ status: 'pending', studentId, $limit: 200 }),
		),
		denied: error => error instanceof ApiError && (error.status === 401 || error.status === 403),
		create: (draft, schoolId, current) => runStudentRouteMutation({
			request: () => register(draft, schoolId, current),
			current,
			successMessage: draft.successMessage,
			versionKeys: ['students', 'enrollments'],
		}),
		navigate: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
	};
}

export function classDirectory(): ClassDirectory {
	return {
		...studentDirectory('class'),
		issue: requestDocumentIssuanceMutation,
		issueBatch: requestDocumentIssuanceBatchMutation,
		memberIds: (query, signal) => getBrowserSchoolClient().queries.getClassRosterMemberIds(query, { signal }),
	};
}
