import type { AnnualProfilePort } from '$lib/application/annual-profile';
import { academicContext } from '$lib/academic/context.svelte';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';

export function composeAnnualProfile(): AnnualProfilePort {
	return {
		listStudentAcademicYearProfiles: (...args) => getBrowserSchoolClient().entities.studentAcademicYearProfiles.list(...args),
		listPlacementStatuses: (...args) => getBrowserSchoolClient().entities.placementStatuses.list(...args),
		listTeacherAcademicYearProfiles: (...args) => getBrowserSchoolClient().entities.teacherAcademicYearProfiles.list(...args),
		listAcademicDisciplines: (...args) => getBrowserSchoolClient().entities.academicDisciplines.list(...args),
		upsertStudentAcademicYearProfile: (...args) => getBrowserSchoolClient().commands.upsertStudentAcademicYearProfile(...args),
		upsertTeacherAcademicYearProfile: (...args) => getBrowserSchoolClient().commands.upsertTeacherAcademicYearProfile(...args),
		removeStudentAcademicYearProfile: (...args) => getBrowserSchoolClient().commands.removeStudentAcademicYearProfile(...args),
		removeTeacherAcademicYearProfile: (...args) => getBrowserSchoolClient().commands.removeTeacherAcademicYearProfile(...args),
		academicContext,
		runMutation,
		authSession,
	};
}
