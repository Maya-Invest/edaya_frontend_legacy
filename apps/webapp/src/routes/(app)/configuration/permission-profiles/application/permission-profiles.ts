import type { runMutation } from '$lib/api/mutations/run-mutation';
import type { BoundOperation, SchoolCommand, SchoolEntity } from '$lib/application/school-operations';
import type { CatalogNavigation } from '../../application/catalog';
import type { loadPermissionProfilesSlice, queryPermissionProfilesListPage } from '../lib/permission-profiles-queries';
import type { runPermissionProfilesRouteMutation } from '../lib/permission-profiles-route-mutation';

export interface PermissionProfilesPort extends CatalogNavigation {
	configurePermissionProfile: SchoolCommand<'configurePermissionProfile'>;
	deleteStaffPermissionProfiles: SchoolEntity<'staffPermissionProfiles', 'delete'>;
	newId: () => string;
	runMutation: typeof runMutation;
	loadPermissionProfilesSlice: BoundOperation<typeof loadPermissionProfilesSlice>;
	queryPermissionProfilesListPage: BoundOperation<typeof queryPermissionProfilesListPage>;
	runPermissionProfilesRouteMutation: typeof runPermissionProfilesRouteMutation;
}
