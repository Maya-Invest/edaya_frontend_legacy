import type { runMutation } from '$lib/api/mutations/run-mutation';
import type { createStaffPermissionAssignmentPayload, saveStaffPermissionAssignmentMutation } from '$lib/api/mutations/staff-permission-assignments.mutations';
import type { loadPermissionCatalog } from '$lib/api/staff-permission-assignments-data';
import type { BoundOperation, SchoolCommand } from '$lib/application/school-operations';

export interface StaffPermissionFormModalPort {
	assignStaffPermission: SchoolCommand<'assignStaffPermission'>;
	runMutation: typeof runMutation;
	createStaffPermissionAssignmentPayload: typeof createStaffPermissionAssignmentPayload;
	saveStaffPermissionAssignmentMutation: typeof saveStaffPermissionAssignmentMutation;
	loadPermissionCatalog: BoundOperation<typeof loadPermissionCatalog>;
}
