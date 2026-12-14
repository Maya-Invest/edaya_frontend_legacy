import type { ReferenceCatalogPort } from '$lib/application/reference-catalog';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';

export function composeReferenceCatalog(): ReferenceCatalogPort {
	return {
		listAcademicDisciplines: (...args) => getBrowserSchoolClient().entities.academicDisciplines.list(...args),
		listPlacementStatuses: (...args) => getBrowserSchoolClient().entities.placementStatuses.list(...args),
		listStaffRoles: (...args) => getBrowserSchoolClient().entities.staffRoles.list(...args),
		configureAcademicDiscipline: (...args) => getBrowserSchoolClient().commands.configureAcademicDiscipline(...args),
		configurePlacementStatus: (...args) => getBrowserSchoolClient().commands.configurePlacementStatus(...args),
		configureStaffRole: (...args) => getBrowserSchoolClient().commands.configureStaffRole(...args),
		deleteAcademicDisciplines: (...args) => getBrowserSchoolClient().entities.academicDisciplines.delete(...args),
		deletePlacementStatuses: (...args) => getBrowserSchoolClient().entities.placementStatuses.delete(...args),
		deleteStaffRoles: (...args) => getBrowserSchoolClient().entities.staffRoles.delete(...args),
		newId: () => crypto.randomUUID(),
		runMutation,
		authSession,
	};
}
