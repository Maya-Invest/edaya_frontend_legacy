import type { StaffDirectory } from '../application/directory';
import { academicContext } from '$lib/academic/context.svelte';
import { listAllEntityPages } from '$lib/api/entity-list-filters';
import { directoryQueries } from '$lib/api/performance';
import { loadDefaultScopeLabels } from '$lib/api/permission-scope-labels';
import { displayProfilePhotoUrl, uploadProfilePhoto } from '$lib/api/profile-photo-upload';
import { getBrowserSchoolClient, routeReadClient } from '$lib/api/school-client';
import { fetchStaffMemberById, fetchStaffMembersPage, mapStaffMembers } from '$lib/api/staff-data';
import { loadStaffPermissionPageData } from '$lib/api/staff-permission-assignments-data';
import { loadPermissionProfileCatalogData, loadStaffPermissionFormData } from '$lib/api/staff-permission-profiles-data';
import { authSession } from '$lib/auth/session.svelte';
import { t } from '$lib/i18n';
import { appGoto } from '$lib/navigation/app-navigation';
import { humanCreationInput } from '$lib/people-profile-fields';
import { loadSchoolStaffRoleOptions } from '$lib/staff/staff-profile-roles';
import { get } from 'svelte/store';
import { runStaffRouteMutation } from '../lib/staff-route-mutation';

export function staffDirectory(): StaffDirectory {
	const scope = () => ({
		schoolId: authSession.schoolId ?? academicContext.schools[0]?.id ?? '',
		academicYearId: academicContext.yearId || academicContext.year?.id || academicContext.years[0]?.id || '',
	});
	return {
		scope,
		identity: () => JSON.stringify([scope(), authSession.authUserId, authSession.userId, academicContext.scopeGeneration, authSession.grants]),
		get classes() { return academicContext.classes; },
		directoryQueries,
		navigate: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
		async page(query, signal) {
			const result = await getBrowserSchoolClient().queries.getStaffDirectory(query, { signal });
			signal.throwIfAborted();
			const staff = mapStaffMembers(result.staff, result.classGroups, result.assignments, result.classSubjects, result.subjects, result.ownerSubjectId);
			return { result, staff };
		},
		legacyPage: (signal, context, input) => fetchStaffMembersPage(routeReadClient(signal), context, input),
		detail: (id, schoolId, signal) => fetchStaffMemberById(routeReadClient(signal), id, schoolId),
		roles: loadSchoolStaffRoleOptions,
		form: schoolId => loadStaffPermissionFormData(getBrowserSchoolClient(), schoolId),
		async permissions(context) {
			const client = getBrowserSchoolClient();
			const [assignments, profiles, defaults] = await Promise.all([
				loadStaffPermissionPageData(client, context, get(t)),
				loadPermissionProfileCatalogData(client, context.schoolId),
				listAllEntityPages(query => client.entities.staffPermissionScopeDefaults.list(query), { baseQuery: { ...context } }),
			]);
			const defaultScopeLabels = await loadDefaultScopeLabels(client, context.academicYearId, defaults.flatMap(row => row.scopes));
			return { ...assignments, ...profiles, defaults, defaultScopeLabels };
		},
		commands: {
			creation: humanCreationInput,
			schoolId: () => authSession.schoolId ?? academicContext.schools[0]?.id ?? 'sch-edaya-ci-cocody',
			mutate: runStaffRouteMutation,
			register: input => getBrowserSchoolClient().commands.registerStaffMember(input),
			update: input => getBrowserSchoolClient().commands.updateStaffMemberProfile(input),
			status: input => getBrowserSchoolClient().commands.updateStaffMemberStatus(input),
			remove: input => getBrowserSchoolClient().commands.removeStaffMember(input),
			assign: input => getBrowserSchoolClient().commands.assignStaffPermission(input),
			unassign: input => getBrowserSchoolClient().commands.removeStaffPermission(input),
			apply: input => getBrowserSchoolClient().commands.applyStaffPermissionProfile(input),
			reorder: input => getBrowserSchoolClient().commands.reorderStaffPermissionProfiles(input),
			detach: input => getBrowserSchoolClient().commands.removeStaffPermissionProfile(input),
			defaults: input => getBrowserSchoolClient().commands.configureStaffPermissionScopeDefaults(input),
			upload: uploadProfilePhoto,
			display: displayProfilePhotoUrl,
			updateOwnPhoto(id, photoUrl) {
				if (authSession.userProfile?.id === id)
					authSession.userProfile = { ...authSession.userProfile, photoUrl };
			},
		},
	};
}
