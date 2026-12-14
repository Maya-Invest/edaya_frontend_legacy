import type { academicContext } from '$lib/academic/context.svelte';
import type { runMutation } from '$lib/api/mutations/run-mutation';
import type { SchoolCommand, SchoolEntity } from '$lib/application/school-operations';
import type { authSession } from '$lib/auth/session.svelte';

export interface AnnualProfilePort {
	listStudentAcademicYearProfiles: SchoolEntity<'studentAcademicYearProfiles', 'list'>;
	listPlacementStatuses: SchoolEntity<'placementStatuses', 'list'>;
	listTeacherAcademicYearProfiles: SchoolEntity<'teacherAcademicYearProfiles', 'list'>;
	listAcademicDisciplines: SchoolEntity<'academicDisciplines', 'list'>;
	upsertStudentAcademicYearProfile: SchoolCommand<'upsertStudentAcademicYearProfile'>;
	upsertTeacherAcademicYearProfile: SchoolCommand<'upsertTeacherAcademicYearProfile'>;
	removeStudentAcademicYearProfile: SchoolCommand<'removeStudentAcademicYearProfile'>;
	removeTeacherAcademicYearProfile: SchoolCommand<'removeTeacherAcademicYearProfile'>;
	academicContext: Pick<typeof academicContext, 'yearId'>;
	runMutation: typeof runMutation;
	authSession: Pick<typeof authSession, 'schoolId' | 'subjectId'>;
}
