import { academicContext } from '$lib/academic/context.svelte';
import { authSession } from '$lib/auth/session.svelte';

export function schoolScopeIdentity() {
	return JSON.stringify([authSession.authUserId, authSession.userId, authSession.subjectId, authSession.schoolId, academicContext.schoolScopeId, academicContext.yearId, academicContext.scopeGeneration, authSession.grants]);
}
