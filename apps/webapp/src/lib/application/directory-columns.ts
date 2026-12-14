import type { academicContext } from '$lib/academic/context.svelte';
import type { SchoolEntity } from '$lib/application/school-operations';
import type { authSession } from '$lib/auth/session.svelte';
import type { entityVersions } from '$lib/entity-versions.svelte';
import type { downloadCsv } from '$lib/list/list-csv-export';
import type { hasAnyPermission, hasPermission } from '$lib/permissions';

export interface DirectoryColumnsPort {
	listStudentAcademicYearProfiles: SchoolEntity<'studentAcademicYearProfiles', 'list'>;
	listPlacementStatuses: SchoolEntity<'placementStatuses', 'list'>;
	listGuardianLinks: SchoolEntity<'guardianLinks', 'list'>;
	listGuardians: SchoolEntity<'guardians', 'list'>;
	listStudentHealthProfiles: SchoolEntity<'studentHealthProfiles', 'list'>;
	listTeacherAcademicYearProfiles: SchoolEntity<'teacherAcademicYearProfiles', 'list'>;
	listAcademicDisciplines: SchoolEntity<'academicDisciplines', 'list'>;
	listTeacherAssignments: SchoolEntity<'teacherAssignments', 'list'>;
	listTeacherUnavailabilities: SchoolEntity<'teacherUnavailabilities', 'list'>;
	listStaffManualPermissionAssignments: SchoolEntity<'staffManualPermissionAssignments', 'list'>;
	listStaffAssignments: SchoolEntity<'staffAssignments', 'list'>;
	translate: (key: string, vars?: Record<string, string | number>) => string;
	academicContext: Pick<typeof academicContext, 'classes' | 'yearId'> & { year?: { label: string } | null };
	authSession: Pick<typeof authSession, 'schoolId' | 'subjectId'> & { grants: readonly unknown[] | null };
	entityVersions: Pick<typeof entityVersions, 'enrollments' | 'guardians' | 'staff' | 'students' | 'subjects' | 'teacherUnavailabilities' | 'teachers'>;
	downloadCsv: typeof downloadCsv;
	hasAnyPermission: typeof hasAnyPermission;
	hasPermission: typeof hasPermission;
}
