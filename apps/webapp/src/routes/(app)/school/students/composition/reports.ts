import type { StudentReports } from '../application/reports';
import { academicContext } from '$lib/academic/context.svelte';
import { loadStudentYearReportResults } from '$lib/api/annual-report-cards-data';
import { loadStudentYearReportCardsData } from '$lib/api/report-cards-data';
import { routeReadClient } from '$lib/api/school-client';
import { reportActions } from '$lib/composition/report-cards';
import { lang, t } from '$lib/i18n';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { hasAnyPermission, hasPermission } from '$lib/permissions';
import { get } from 'svelte/store';
import { runStudentRouteMutation } from '../lib/student-route-mutation';

export function studentReports(): StudentReports {
	return {
		...reportActions(),
		versions: () => new RouteVersionSnapshot(['students', 'reportCards', 'evaluations', 'subjects', 'documents']),
		year: () => academicContext.yearId,
		periods: () => academicContext.periods.filter(period => period.academicYearId === academicContext.yearId),
		allowed: hasPermission,
		any: hasAnyPermission,
		language: () => get(lang),
		message: key => get(t)(key),
		student: (id, year, periods, signal) => loadStudentYearReportCardsData(routeReadClient(signal), id, year, periods),
		annual: (id, periods, signal) => loadStudentYearReportResults(routeReadClient(signal), id, periods),
		mutate: runStudentRouteMutation,
	};
}
