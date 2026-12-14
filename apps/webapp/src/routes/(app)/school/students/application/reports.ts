import type { RequestDocumentIssuanceInput } from '$lib/api/documents-types';
import type { AnnualReportResult } from '$lib/application/annual-report';
import type { ReportActions, ReportCommands } from '$lib/application/report-cards';
import type { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import type { ReportCardResult } from '$lib/types/report-cards';
import type { AcademicPeriod } from '$lib/types/school';
import type { StudentRouteMutationOptions } from '../lib/student-route-mutation';

type Permission = 'REPORT_CARD_READ' | 'REPORT_CARD_GENERATE' | 'REPORT_CARD_PUBLISH';
interface Scope { studentId?: string; classId?: string }
export interface StudentReports extends ReportCommands, ReportActions {
	versions: () => Pick<RouteVersionSnapshot, 'isStale' | 'markLoaded' | 'hasLoaded'>;
	year: () => string;
	periods: () => AcademicPeriod[];
	allowed: (permission: Permission, scope: Scope) => boolean;
	any: (permissions: Permission[], scope: Scope) => boolean;
	language: () => RequestDocumentIssuanceInput['locale'];
	message: (key: string) => string;
	student: (id: string, year: string, periods: string[], signal: AbortSignal) => Promise<{ results: ReportCardResult[]; raw: AnnualReportResult[] }>;
	annual: (id: string, periods: string[], signal?: AbortSignal) => Promise<AnnualReportResult[]>;
	mutate: <T>(options: StudentRouteMutationOptions<T>) => Promise<T | null>;
}
