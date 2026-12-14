import type { ClassReports } from '../application/reports';
import { academicContext } from '$lib/academic/context.svelte';
import { listAllEntityPages, reportCardResultsForClassPeriod } from '$lib/api/entity-list-filters';
import { requestDocumentIssuanceBatchMutation } from '$lib/api/mutations/documents.mutations';
import { loadClassReportDetail } from '$lib/api/report-cards-data';
import { getBrowserSchoolClient, routeReadClient } from '$lib/api/school-client';
import { reportActions } from '$lib/composition/report-cards';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { ApiError } from '@maya-invest/edaya-api-client';
import { runReportCardsRouteMutation } from '../lib/report-cards-route-mutation';

export function classReports(): ClassReports {
	return {
		...reportActions(),
		period: () => academicContext.periodId ?? '',
		ready: () => academicContext.shellReady,
		versions: () => new RouteVersionSnapshot(['reportCards', 'students', 'guardians', 'enrollments', 'subjects', 'evaluations']),
		mutate: runReportCardsRouteMutation,
		roster: (query, signal) => getBrowserSchoolClient().queries.getClassReportRoster(query, { signal }),
		detail: (id, classId, periodId, signal) => loadClassReportDetail(signal ? routeReadClient(signal) : getBrowserSchoolClient(), id, classId, periodId),
		unavailable: error => error instanceof ApiError && [401, 403, 404].includes(error.status),
		async name(id, signal) {
			try {
				const student = await routeReadClient(signal).entities.students.get(id);
				return [student.firstName, student.lastName].join(' ').trim();
			}
			catch (error) {
				if (!(error instanceof ApiError) || ![403, 404].includes(error.status))
					throw error;
				return undefined;
			}
		},
		published(classId, periodId) {
			const client = getBrowserSchoolClient();
			return listAllEntityPages(query => client.entities.results.list(query), {
				baseQuery: { ...reportCardResultsForClassPeriod(classId, periodId), status: 'published' },
			});
		},
		issueBatch: requestDocumentIssuanceBatchMutation,
	};
}
