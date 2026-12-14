import type { StaffSchoolMembership } from '$lib/auth/types';
import { invalidateAll } from '$app/navigation';
import { academicContext } from '$lib/academic/context.svelte';
import { configureBrowserSchoolClient, createMembershipSchoolClient } from '$lib/api/school-client';
import { fetchSchoolYears } from '$lib/api/shell-data';
import { createSchoolSwitch } from '$lib/application/switch-school';
import { bootstrapSession, resetBootstrapSession } from '$lib/auth/bootstrap';
import { bootstrapAppShell, invalidateAppShellBootstrapCache, resetAppShellBootstrap } from '$lib/auth/bootstrap-app';
import { persistSelectedSchoolId } from '$lib/auth/school-membership';
import { authSession } from '$lib/auth/session.svelte';
import { appGoto, appPath } from '$lib/navigation/app-navigation';
import { canAccessPath } from '$lib/navigation/nav-permissions';
import { invalidatePageQueryCache } from '$lib/queries/page-query-cache';

export function previewSchoolYears(membership: StaffSchoolMembership) {
	return fetchSchoolYears(createMembershipSchoolClient(membership), membership.schoolId);
}

export const switchActiveSchool = createSchoolSwitch({
	get academicContext() { return academicContext; },
	get authSession() { return authSession; },
	persistSelectedSchoolId,
	resetBootstrapSession,
	resetAppShellBootstrap,
	invalidateAppShellBootstrapCache,
	invalidatePageQueryCache,
	configureBrowserSchoolClient,
	bootstrapSession,
	bootstrapAppShell,
	pathname: () => typeof window === 'undefined' ? undefined : window.location.pathname,
	canAccessPath,
	dashboard: options => appGoto(appPath('/(app)/dashboard'), options),
	invalidateAll,
});
