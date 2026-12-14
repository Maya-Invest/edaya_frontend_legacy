import type { ClassDirectory } from '../application/classes';
import { academicContext } from '$lib/academic/context.svelte';
import { listAllEntityPages, staffAssignmentsForClassGroup } from '$lib/api/entity-list-filters';
import { safeOptionalEntityList } from '$lib/api/safe-entity-access';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { fetchStaffMembers } from '$lib/api/staff-data';
import { loadPermissionCatalog } from '$lib/api/staff-permission-assignments-data';
import { fetchHomeroomTeacherSources } from '$lib/api/teacher-display';
import { refreshClasses } from '$lib/auth/bootstrap-app';
import { authSession } from '$lib/auth/session.svelte';
import { appGoto } from '$lib/navigation/app-navigation';
import { queryClient } from '$lib/queries/client';
import { runClassesRouteMutation } from '../lib/classes-route-mutation';

async function fetchClassGroupStaffAssignments(classGroupId: string) {
	const client = queryClient();
	return client.entities.staffAssignments.list(staffAssignmentsForClassGroup(classGroupId));
}

async function fetchStaffDirectory() {
	const client = queryClient();
	const schoolId = academicContext.schools[0]?.id ?? '';
	if (!schoolId) {
		return [];
	}

	return fetchStaffMembers(client, {
		schoolId,
		academicYearId: academicContext.yearId,
	});
}

async function fetchTeachersDirectory() {
	const client = queryClient();
	const schoolId = academicContext.schools[0]?.id ?? '';
	if (!schoolId) {
		return [];
	}
	return safeOptionalEntityList(() =>
		listAllEntityPages(query => client.entities.teachers.list(query), {
			baseQuery: { schoolId },
		}),
	);
}

async function fetchPermissionCatalogEntries() {
	return loadPermissionCatalog(queryClient());
}

export function classDirectory(): ClassDirectory {
	return {
		get classes() { return academicContext.classes; },
		identity: () => JSON.stringify([authSession.authUserId, authSession.userId, authSession.grants, authSession.schoolId, academicContext.yearId, academicContext.scopeGeneration]),
		navigate: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
		yearId: () => academicContext.yearId,
		staff: fetchStaffDirectory,
		teachers: fetchTeachersDirectory,
		assignments: fetchClassGroupStaffAssignments,
		permissions: fetchPermissionCatalogEntries,
		homeroom: (id, year) => fetchHomeroomTeacherSources(getBrowserSchoolClient(), id, year),
		writes: {
			scope: () => ({
				schoolId: authSession.schoolId ?? academicContext.schools[0]?.id ?? '',
				academicYearId: academicContext.resolveAcademicYearIdForApi() ?? '',
			}),
			nextId: () => crypto.randomUUID(),
			create: input => getBrowserSchoolClient().commands.createClassGroup(input),
			update: input => getBrowserSchoolClient().commands.updateClassGroupConfiguration(input),
			assignTeacher: input => getBrowserSchoolClient().commands.assignTeacher(input),
			removeTeacher: input => getBrowserSchoolClient().commands.removeTeacherAssignment(input),
			assignStaff: input => getBrowserSchoolClient().commands.assignStaff(input),
			removeStaff: input => getBrowserSchoolClient().commands.removeStaffAssignment(input),
			mutate: runClassesRouteMutation,
			refresh: refreshClasses,
		},
	};
}
