import type { PermissionProfilesPort } from '../application/permission-profiles';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadPermissionProfilesSlice, queryPermissionProfilesListPage } from '../lib/permission-profiles-queries';
import { runPermissionProfilesRouteMutation } from '../lib/permission-profiles-route-mutation';

export function composePermissionProfiles(): PermissionProfilesPort {
	return {
		configurePermissionProfile: (...args) => getBrowserSchoolClient().commands.configurePermissionProfile(...args),
		deleteStaffPermissionProfiles: (...args) => getBrowserSchoolClient().entities.staffPermissionProfiles.delete(...args),
		newId: () => crypto.randomUUID(),
		runMutation,
		loadPermissionProfilesSlice,
		queryPermissionProfilesListPage,
		runPermissionProfilesRouteMutation,
	};
}
