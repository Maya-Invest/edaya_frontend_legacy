import { getBrowserSchoolClient } from '$lib/api/school-client';
import { fetchAppShellData } from '$lib/api/shell-data';
import { authSession } from '$lib/auth/session.svelte';

export async function getAppShellData(catalog?: import('$lib/api/shell-data').AcademicCatalog, section?: import('$lib/api/shell-data').ReadSection) {
	return fetchAppShellData(getBrowserSchoolClient(), {
		catalog,
		section,
		fallbackSchoolId: authSession.schoolId,
	});
}
