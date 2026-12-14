import type { runMutation } from '$lib/api/mutations/run-mutation';
import type { SchoolCommand, SchoolEntity } from '$lib/application/school-operations';
import type { authSession } from '$lib/auth/session.svelte';

export interface ReferenceCatalogPort {
	listAcademicDisciplines: SchoolEntity<'academicDisciplines', 'list'>;
	listPlacementStatuses: SchoolEntity<'placementStatuses', 'list'>;
	listStaffRoles: SchoolEntity<'staffRoles', 'list'>;
	configureAcademicDiscipline: SchoolCommand<'configureAcademicDiscipline'>;
	configurePlacementStatus: SchoolCommand<'configurePlacementStatus'>;
	configureStaffRole: SchoolCommand<'configureStaffRole'>;
	deleteAcademicDisciplines: SchoolEntity<'academicDisciplines', 'delete'>;
	deletePlacementStatuses: SchoolEntity<'placementStatuses', 'delete'>;
	deleteStaffRoles: SchoolEntity<'staffRoles', 'delete'>;
	newId: () => string;
	runMutation: typeof runMutation;
	authSession: Pick<typeof authSession, 'schoolId'>;
}
