import type { runMutation } from '$lib/api/mutations/run-mutation';
import type { SchoolCommand, SchoolEntity } from '$lib/application/school-operations';
import type { loadPermissionProfilesSlice, queryPermissionProfilesListPage } from '../lib/permission-profiles-queries';
import type { runPermissionProfilesRouteMutation } from '../lib/permission-profiles-route-mutation';

export interface PermissionProfilesPort {
	configurePermissionProfile: SchoolCommand<'configurePermissionProfile'>;
	deleteStaffPermissionProfiles: SchoolEntity<'staffPermissionProfiles', 'delete'>;
	newId: () => string;
	runMutation: typeof runMutation;
	loadPermissionProfilesSlice: typeof loadPermissionProfilesSlice;
	queryPermissionProfilesListPage: typeof queryPermissionProfilesListPage;
	runPermissionProfilesRouteMutation: typeof runPermissionProfilesRouteMutation;
}
