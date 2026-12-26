import type { AccountStatement, StudentFinanceSummary, StudentInvoice } from '$lib/api/finance-types';
import type { StudentDocuments } from '../../../application/documents';
import type { PageQueryRequest } from '../../../lib/student-page-status';
import { studentDetailIdFromPathname } from '$lib/api/student-detail-url';
import { VersionedRouteQuery } from '$lib/navigation/versioned-route-query';
import { getContext, setContext } from 'svelte';
import { resolveStudentPageLoad } from '../../../lib/student-page-status';
import { billingStatusTone } from './student-finance-tab.selectors';

export { billingStatusTone };

const STUDENT_FINANCE_TAB_KEY = Symbol('student-finance-tab');

export interface StudentFinanceTabSlice {
	studentId: string;
	summary: StudentFinanceSummary | null;
	statement: AccountStatement | null;
	charges: StudentInvoice[] | null;
}

export type StudentFinanceTabSeed = Partial<Omit<StudentFinanceTabSlice, 'studentId'>>;

function emptySlice(studentId: string): StudentFinanceTabSlice {
	return { studentId, summary: null, statement: null, charges: null };
}

export class StudentFinanceTabState {
	private readonly versionedQuery: VersionedRouteQuery;
	private generation = 0;
	private scope = $state('');
	invalidateIfStale = () => this.versionedQuery.invalidateIfStale();

	readonly performRequestDocumentIssuance;
	slice = $state<StudentFinanceTabSlice | null>(null);

	constructor(private readonly service: StudentDocuments & { financeVersions: ConstructorParameters<typeof VersionedRouteQuery>[0] }) {
		this.versionedQuery = new VersionedRouteQuery(service.financeVersions);
		this.performRequestDocumentIssuance = service.actions.issue;
	}

	clear() {
		this.generation++;
		this.versionedQuery.clear();
		this.slice = null;
	}

	seed(studentId: string, data: StudentFinanceTabSeed) {
		const previous = this.forStudent(studentId) ?? emptySlice(studentId);
		this.scope = this.service.identity();
		this.slice = { ...previous, ...data, studentId };
	}

	private forStudent(studentId: string) {
		return this.scope === this.service.identity() && this.slice?.studentId === studentId ? this.slice : null;
	}

	restrictedFor(studentId: string) {
		return this.forStudent(studentId)?.charges === null;
	}

	summaryFor(studentId: string) {
		return this.forStudent(studentId)?.summary ?? null;
	}

	chargesFor(studentId: string) {
		return this.forStudent(studentId)?.charges ?? [];
	}

	statementFor(studentId: string) {
		return this.forStudent(studentId)?.statement ?? null;
	}

	query() {
		return this.versionedQuery.track((url: URL, request?: PageQueryRequest) => resolveStudentPageLoad(url, {
			empty: () => ({}),
			load: async (signal) => {
				const studentId = studentDetailIdFromPathname(url.pathname);
				const scope = this.service.identity();
				const generation = ++this.generation;
				if (!studentId)
					return {};
				const data = await this.service.finance(studentId, signal);
				if (data && !signal.aborted && generation === this.generation && scope === this.service.identity())
					this.seed(studentId, data);
				return {};
			},
			hasItems: () => true,
		}, request));
	}
}

export function setStudentFinanceTabState(state: StudentFinanceTabState) {
	setContext(STUDENT_FINANCE_TAB_KEY, state);
}

export function getStudentFinanceTabState() {
	return getContext<StudentFinanceTabState>(STUDENT_FINANCE_TAB_KEY);
}
