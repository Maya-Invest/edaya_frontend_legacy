import type { AnnualReportResult } from '$lib/application/annual-report';
import type { getBrowserSchoolClient } from './school-client';
import { listAllEntityPagesForIdFilters } from './entity-list-filters';

export type { AnnualReportResult, AnnualReportReview } from '$lib/application/annual-report';
export { annualReportPublicationReady, annualReportReadiness } from '$lib/application/annual-report';

export async function loadStudentYearReportResults(
	client: ReturnType<typeof getBrowserSchoolClient>,
	studentId: string,
	periodIds: string[],
): Promise<AnnualReportResult[]> {
	return listAllEntityPagesForIdFilters(query => client.entities.results.list(query), [
		{ field: 'periodId', ids: periodIds },
	], { extraQuery: { studentId } });
}
