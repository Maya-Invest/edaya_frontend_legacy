import type { StaffPermissionFormModalPort } from '$lib/application/staff-permission-form-modal';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { createStaffPermissionAssignmentPayload, saveStaffPermissionAssignmentMutation } from '$lib/api/mutations/staff-permission-assignments.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadPermissionCatalog } from '$lib/api/staff-permission-assignments-data';

export function composeStaffPermissionFormModal(): StaffPermissionFormModalPort {
	return {
		assignStaffPermission: (...args) => getBrowserSchoolClient().commands.assignStaffPermission(...args),
		runMutation,
		createStaffPermissionAssignmentPayload,
		saveStaffPermissionAssignmentMutation,
		loadPermissionCatalog: (...args) => loadPermissionCatalog(getBrowserSchoolClient(), ...args),
	};
}
