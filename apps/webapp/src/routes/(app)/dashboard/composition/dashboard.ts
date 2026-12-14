import type { DashboardPort } from '../application/dashboard';
import { academicContext } from '$lib/academic/context.svelte';
import { authSession } from '$lib/auth/session.svelte';
import { queryClient } from '$lib/queries/client';

export function composeDashboard(): DashboardPort {
	return {
		identity: () => JSON.stringify([authSession.authUserId, authSession.userId, authSession.schoolId, authSession.grants, academicContext.scopeGeneration]),
		schoolId: () => authSession.schoolId,
		resolveAcademicYearIdForApi: () => academicContext.resolveAcademicYearIdForApi(),
		resolveSelectionForApi: () => academicContext.resolveSelectionForApi(),
		getSchoolOverview: (...args) => queryClient().queries.getSchoolOverview(...args),
	};
}
