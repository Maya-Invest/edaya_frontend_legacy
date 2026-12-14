import type { SchoolOverviewResponse } from '$lib/api/dashboard-data';
import type { SchoolQuery } from '$lib/application/school-operations';

export interface DashboardPort {
	identity: () => string;
	schoolId: () => string | null;
	resolveAcademicYearIdForApi: () => string | null | undefined;
	resolveSelectionForApi: () => { academicPeriodId: string } | null;
	getSchoolOverview: SchoolQuery<'getSchoolOverview'>;
}

export async function fetchSchoolOverview(
	ports: DashboardPort,
	signal?: AbortSignal,
): Promise<SchoolOverviewResponse | null> {
	const schoolId = ports.schoolId();
	if (!schoolId) {
		throw new Error('Missing school context for dashboard overview');
	}

	const academicYearId = ports.resolveAcademicYearIdForApi();
	if (!academicYearId) {
		return null;
	}

	const selection = ports.resolveSelectionForApi();
	return await ports.getSchoolOverview({
		schoolId,
		academicYearId,
		...(selection ? { academicPeriodId: selection.academicPeriodId } : {}),
	}, { signal });
}
