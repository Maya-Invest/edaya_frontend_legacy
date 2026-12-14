import type { StaffPermissionAssignmentView } from '$lib/api/staff-permission-assignments-data';
import type { StaffMember } from '$lib/types/school';
import { createStaffPermissionAssignmentPayload } from '$lib/api/mutations/staff-permission-assignments.mutations';

export function buildStaffPermissionPayload(
	staff: StaffMember,
	input: {
		id: string;
		permission: StaffPermissionAssignmentView['permission'];
		scopes: StaffPermissionAssignmentView['scopes'];
		customScopes?: StaffPermissionAssignmentView['scopes'];
		useDefaultScopes?: boolean;
	},
) {
	return createStaffPermissionAssignmentPayload({
		id: input.id,
		staffId: staff.id,
		permission: input.permission,
		scopes: input.scopes,
	});
}
