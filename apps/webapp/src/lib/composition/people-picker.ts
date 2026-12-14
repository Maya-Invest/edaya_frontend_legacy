import type { PickerScope, StaffPickerPort, StudentPickerPort } from '$lib/application/people-picker';
import { academicContext } from '$lib/academic/context.svelte';
import { fetchPeopleSources, mapStudents } from '$lib/api/people-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { fetchStaffMembers } from '$lib/api/staff-data';
import { authSession } from '$lib/auth/session.svelte';

function scope(schoolId: string): PickerScope {
	const academicYearId = academicContext.yearId;
	const identity = JSON.stringify([schoolId, academicYearId, academicContext.scopeGeneration, authSession.schoolId, authSession.authUserId, authSession.userId, authSession.grants]);
	return { schoolId, academicYearId, identity };
}

export function composeStaffPicker(): StaffPickerPort {
	return {
		scope: () => scope(academicContext.schools[0]?.id ?? ''),
		read: ({ schoolId, academicYearId }) => fetchStaffMembers(getBrowserSchoolClient(), { schoolId, academicYearId }),
	};
}

export function composeStudentPicker(): StudentPickerPort {
	return {
		scope: () => scope(authSession.schoolId ?? ''),
		read: async ({ schoolId }) => mapStudents(await fetchPeopleSources(getBrowserSchoolClient(), schoolId)),
	};
}
