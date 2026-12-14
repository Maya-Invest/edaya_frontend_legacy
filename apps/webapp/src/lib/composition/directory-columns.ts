import type { DirectoryColumnsPort } from '$lib/application/directory-columns';
import { academicContext } from '$lib/academic/context.svelte';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { entityVersions } from '$lib/entity-versions.svelte';
import { t } from '$lib/i18n';
import { downloadCsv } from '$lib/list/list-csv-export';
import { hasAnyPermission, hasPermission } from '$lib/permissions';
import { get } from 'svelte/store';

export function composeDirectoryColumns(): DirectoryColumnsPort {
	return {
		listStudentAcademicYearProfiles: (...args) => getBrowserSchoolClient().entities.studentAcademicYearProfiles.list(...args),
		listPlacementStatuses: (...args) => getBrowserSchoolClient().entities.placementStatuses.list(...args),
		listGuardianLinks: (...args) => getBrowserSchoolClient().entities.guardianLinks.list(...args),
		listGuardians: (...args) => getBrowserSchoolClient().entities.guardians.list(...args),
		listStudentHealthProfiles: (...args) => getBrowserSchoolClient().entities.studentHealthProfiles.list(...args),
		listTeacherAcademicYearProfiles: (...args) => getBrowserSchoolClient().entities.teacherAcademicYearProfiles.list(...args),
		listAcademicDisciplines: (...args) => getBrowserSchoolClient().entities.academicDisciplines.list(...args),
		listTeacherAssignments: (...args) => getBrowserSchoolClient().entities.teacherAssignments.list(...args),
		listTeacherUnavailabilities: (...args) => getBrowserSchoolClient().entities.teacherUnavailabilities.list(...args),
		listStaffManualPermissionAssignments: (...args) => getBrowserSchoolClient().entities.staffManualPermissionAssignments.list(...args),
		listStaffAssignments: (...args) => getBrowserSchoolClient().entities.staffAssignments.list(...args),
		translate: (key, vars) => get(t)(key, vars),
		academicContext,
		authSession,
		entityVersions,
		downloadCsv,
		hasAnyPermission,
		hasPermission,
	};
}
