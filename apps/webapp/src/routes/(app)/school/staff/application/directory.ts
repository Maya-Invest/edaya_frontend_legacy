import type { RenderedPermissionScope } from '$lib/api/permission-scope-labels';
import type { components, operations } from '$lib/api/schema';
import type { PaginatedStaffData, StaffPageRequest } from '$lib/api/staff-data';
import type { StaffPermissionAssignmentView } from '$lib/api/staff-permission-assignments-data';
import type { StaffPermissionFormData } from '$lib/api/staff-permission-profiles-data';
import type { StaffRoleOption } from '$lib/staff/staff-profile-roles';
import type { ClassNode, StaffMember } from '$lib/types/school';
import type { StaffPort } from './staff';

type Schema = components['schemas'];
interface Scope { schoolId: string; academicYearId: string }

interface PermissionData extends StaffPermissionFormData {
	assignments: StaffPermissionAssignmentView[];
	bindings: Schema['StaffPermissionProfileBinding'][];
	defaults: Schema['StaffPermissionScopeDefaults'][];
	defaultScopeLabels: Record<string, RenderedPermissionScope>;
}

export interface StaffDirectory {
	readonly classes: ClassNode[];
	scope: () => Scope;
	identity: () => string;
	navigate: (href: string) => void;
	directoryQueries: boolean;
	page: (query: NonNullable<operations['queries.getStaffDirectory']['parameters']['query']>, signal: AbortSignal) => Promise<{
		staff: StaffMember[];
		result: Pick<Schema['StaffDirectoryPage'], 'total' | 'assignments' | 'classSubjects'>;
	}>;
	legacyPage: (signal: AbortSignal | undefined, scope: Scope, request: StaffPageRequest) => Promise<PaginatedStaffData>;
	detail: (id: string, schoolId: string, signal: AbortSignal) => Promise<StaffMember | null>;
	permissions: (scope: Scope) => Promise<PermissionData>;
	form: (schoolId: string) => Promise<StaffPermissionFormData>;
	roles: (schoolId: string, translate: (key: string) => string) => Promise<StaffRoleOption[]>;
	commands: StaffPort;
}

export function summarizeBindings({ bindings, assignments }: PermissionData) {
	const labels: Record<string, string> = {};
	for (const binding of bindings) {
		const matching = assignments.filter(row => row.sourceProfileBindingId === binding.id);
		labels[binding.id] = [...new Set(matching.map(row => row.scopeLabel))].join('; ') || '—';
	}
	return labels;
}
