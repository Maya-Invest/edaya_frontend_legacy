import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { PermissionProfilesPageState } from '../permission-profiles-page.svelte';
import { academicContext } from '$lib/academic/context.svelte';
import { loadPermissionCatalog } from '$lib/api/staff-permission-assignments-data';
import { loadPermissionProfileCatalogData } from '$lib/api/staff-permission-profiles-data';
import { authSession } from '$lib/auth/session.svelte';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { emptyPermissionProfilesSlice } from './permission-profiles-helpers';

function resolveSchoolId(): string | null {
	return authSession.schoolId ?? academicContext.schools[0]?.id ?? null;
}

export async function loadPermissionProfilesSlice(currentClient: typeof getBrowserSchoolClient) {
	const schoolId = resolveSchoolId();
	if (!schoolId) {
		return emptyPermissionProfilesSlice();
	}
	const client = currentClient();
	const [catalogData, catalog] = await Promise.all([
		loadPermissionProfileCatalogData(client, schoolId),
		loadPermissionCatalog(client),
	]);
	return {
		profiles: catalogData.profiles,
		bindings: catalogData.bindings,
		catalog,
	};
}

export function queryPermissionProfilesListPage(currentClient: typeof getBrowserSchoolClient, state: PermissionProfilesPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyPermissionProfilesSlice(),
		load: async (signal) => {
			const data = await loadPermissionProfilesSlice(currentClient);
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: listPageHasItems,
		errorMessage: 'Unable to load permission profiles.',
	}, request);
}
