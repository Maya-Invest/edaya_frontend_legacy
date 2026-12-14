import type { DocumentIssuance, RequestDocumentIssuanceInput } from '$lib/api/documents-types';
import type { components } from '$lib/api/schema';

type Schema = components['schemas'];
type Generate = Schema['GenerateReportCardResultCommand'];
type Publish = Schema['PublishReportCardResultCommand'];
interface Comment { requestId?: string; resultId: string; expectedVersion: number; successMessage?: string }

export interface ReportCommands {
	now: () => string;
	nextId: () => string;
	generate: (input: Generate) => Promise<unknown>;
	publish: (input: Publish) => Promise<unknown>;
}

export interface ReportActions {
	identity: () => string;
	writeSections: (input: Comment & { sections: { sectionId: string; comment: string | null }[] }) => Promise<boolean>;
	writeHomeroom: (input: Comment & { teacherComment: string }) => Promise<boolean>;
	issue: (input: Omit<RequestDocumentIssuanceInput, 'requestId' | 'locale'> & {
		locale?: RequestDocumentIssuanceInput['locale'];
		successMessage?: string;
	}) => Promise<DocumentIssuance | null>;
}

export function reportCommands(port: ReportCommands) {
	return {
		generate: (studentId: string, periodId: string, id = port.nextId(), aggregation?: Generate['aggregation']) =>
			port.generate({ id, studentId, periodId, generatedAt: port.now(), ...(aggregation && { aggregation }) }),
		publish: (id: string, studentId: string, periodId: string, reviewed: {
			version?: number;
			gradingPolicyRevision?: number;
			reportConfigurationRevision: number;
		}) => port.publish({
			id,
			studentId,
			periodId,
			publishedAt: port.now(),
			reviewedDraftVersion: reviewed.version!,
			reviewedGradingRevision: reviewed.gradingPolicyRevision!,
			reviewedReportConfigurationRevision: reviewed.reportConfigurationRevision,
		}),
	};
}

/** A late completion must never unlock a newer operation on the same report. */
export class ReportOperations {
	private readonly pending = new Map<string, symbol>();

	clear() {
		this.pending.clear();
	}

	async run<T>(key: string, active: () => boolean, work: (current: () => boolean) => Promise<T>): Promise<T | null> {
		if (this.pending.has(key) || !active())
			return null;
		const token = Symbol('report-operation');
		this.pending.set(key, token);
		const current = () => this.pending.get(key) === token && active();
		try {
			const result = await work(current);
			return current() ? result : null;
		}
		finally {
			if (this.pending.get(key) === token)
				this.pending.delete(key);
		}
	}
}
