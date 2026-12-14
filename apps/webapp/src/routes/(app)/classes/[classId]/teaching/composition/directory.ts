import type { TeachingDirectory } from '../application/teaching';
import { academicContext } from '$lib/academic/context.svelte';
import { requestDocumentIssuanceMutation } from '$lib/api/mutations/documents.mutations';
import { createScheduleMutation } from '$lib/api/mutations/schedule.mutations';
import { createSubjectForClassMutation, updateSubjectMutation } from '$lib/api/mutations/subject.mutations';
import { getBrowserSchoolClient, routeReadClient } from '$lib/api/school-client';
import { loadSubjectCategories } from '$lib/api/subject-categories-data';
import { loadClassSubjects } from '$lib/api/subjects-data';
import { authSession } from '$lib/auth/session.svelte';
import { loadSubjectParticipationRevisions } from '$lib/subjects/update-subject';
import { runTeachingRouteMutation } from '../lib/teaching-route-mutation';

export function teachingDirectory(): TeachingDirectory {
	return {
		identity: () => JSON.stringify([authSession.authUserId, authSession.userId, authSession.schoolId, academicContext.scopeGeneration, academicContext.yearId, authSession.grants]),
		subjects: (classId, signal) => loadClassSubjects(routeReadClient(signal), classId),
		revisions: id => loadSubjectParticipationRevisions(getBrowserSchoolClient(), id),
		categories: id => loadSubjectCategories(getBrowserSchoolClient(), id),
		update: updateSubjectMutation,
		create: createSubjectForClassMutation,
		schedule: createScheduleMutation,
		document: requestDocumentIssuanceMutation,
		offer: input => getBrowserSchoolClient().commands.setClassSubjectOffered(input),
		remove: id => getBrowserSchoolClient().entities.classSubjects.delete({ id }),
		mutate: runTeachingRouteMutation,
	};
}
