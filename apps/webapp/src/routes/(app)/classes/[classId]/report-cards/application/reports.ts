import type { components } from '$lib/api/schema';
import type { ReportActions, ReportCommands } from '$lib/application/report-cards';
import type { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import type { ReportCardResult } from '$lib/types/report-cards';
import type { ReportCardsRouteMutationOptions } from '../lib/report-cards-route-mutation';
import { reportCommands } from '$lib/application/report-cards';

type Schema = components['schemas'];

export interface ClassReports extends ReportCommands, ReportActions {
	period: () => string;
	ready: () => boolean;
	versions: () => Pick<RouteVersionSnapshot, 'capture' | 'markLoaded' | 'isStale' | 'hasLoaded'>;
	roster: (query: Schema['ClassReportRosterQuery'], signal?: AbortSignal) => Promise<Schema['ClassReportRosterResponse']>;
	detail: (id: string, classId: string, periodId: string, signal?: AbortSignal) => Promise<ReportCardResult | undefined>;
	unavailable: (error: unknown) => boolean;
	name: (id: string, signal: AbortSignal) => Promise<string | undefined>;
	published: (classId: string, periodId: string) => Promise<{ id: string; studentId: string }[]>;
	issueBatch: (request: {
		templateKey: 'report-card.v1';
		items: { sourceId: string; requestId: string; studentId: string; classGroupId: string }[];
		successMessage?: string;
	}) => Promise<unknown>;
	mutate: <T>(options: ReportCardsRouteMutationOptions<T>) => Promise<T | null>;
}

export interface ReportRosterSelection {
	scope: string;
	classId: string;
	periodId: string;
	filters: { q: string; status: string };
}
export type ReportListHeader = Pick<ReportCardResult, 'id' | 'status' | 'overallAverage' | 'grading' | 'classRank' | 'classSize' | 'studentId'>;
export interface ReportPupil { id: string; name: string; report?: ReportListHeader }
export async function readReportPage(port: Pick<ClassReports, 'roster'>, selection: ReportRosterSelection, cursor?: string, signal?: AbortSignal) {
	const { filters, classId, periodId } = selection;
	const empty = { items: [] as ReportPupil[], total: 0, nextCursor: null, missingValues: false, missingGrading: false };
	// A stored draft is shown as "generated" by the staff workspace.
	if (!classId || !periodId || filters.status === 'draft')
		return empty;
	const status = filters.status === 'none' || filters.status === 'published' ? filters.status : filters.status === 'generated' ? 'draft' : undefined;
	const page = await port.roster({ classGroupId: classId, periodId, q: filters.q || undefined, status, cursor }, signal);
	const items: ReportPupil[] = page.items.map(({ studentId, studentName, report }) => ({
		id: studentId,
		name: studentName,
		report: report
			? { id: report.id, studentId, status: report.status === 'draft' ? 'generated' : 'published', overallAverage: report.overallAverage ?? undefined, grading: report.grading ?? undefined, classRank: report.rank ?? undefined, classSize: report.classSize ?? undefined }
			: undefined,
	}));
	return { items, total: page.matchedPupils, nextCursor: page.nextCursor, missingValues: page.missingValues, missingGrading: page.missingGrading };
}

export function classReportService(port: ClassReports) {
	const commands = reportCommands(port);
	function generate(studentId: string, periodId: string) {
		return commands.generate(studentId, periodId, `rcr-${studentId}-${periodId}`);
	}
	return {
		generate,
		read: (selection: ReportRosterSelection, cursor?: string, signal?: AbortSignal) => readReportPage(port, selection, cursor, signal),
		async all(selection: ReportRosterSelection, current: () => boolean) {
			const items: ReportPupil[] = [];
			let cursor: string | undefined;
			do {
				if (!current())
					return [];
				const page = await readReportPage(port, selection, cursor);
				items.push(...page.items);
				cursor = page.nextCursor ?? undefined;
			} while (cursor);
			return items;
		},
		async generateMissing(pupils: ReportPupil[], periodId: string, current: () => boolean) {
			for (const pupil of pupils) {
				if (!current())
					return null;
				await generate(pupil.id, periodId);
			}
			return current() ? pupils.length : null;
		},
		async publish(existing: ReportCardResult, periodId: string, reviewedRevision?: boolean) {
			if (existing.revisedDraft && !reviewedRevision)
				return false;
			await commands.publish(existing.id, existing.studentId, periodId, existing.revisedDraft ?? existing);
			return true;
		},
		async exportPublished(classId: string, periodId: string, successMessage: string, current: () => boolean) {
			const published = await port.published(classId, periodId);
			// The issuance command accepts up to 50 reports per transaction.
			for (let start = 0; start < published.length && current(); start += 50) {
				const response = await port.issueBatch({
					templateKey: 'report-card.v1',
					items: published.slice(start, start + 50).map(entry => ({
						sourceId: entry.id,
						requestId: port.nextId(),
						studentId: entry.studentId,
						classGroupId: classId,
					})),
					successMessage: start + 50 >= published.length ? successMessage : undefined,
				});
				if (!response)
					return;
			}
		},
	};
}
