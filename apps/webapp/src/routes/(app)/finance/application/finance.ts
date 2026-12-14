import type { DocumentIssuance, DocumentTemplateKey, RequestDocumentIssuanceBatchItem, RequestDocumentIssuanceInput } from '$lib/api/documents-types';
import type { FinancePayment, StudentYearAccountView } from '$lib/api/finance-data';
import type { AllocationPlan, AllocationPreview, FinanceOverview, PaymentMethod, PaymentSettlementHistory } from '$lib/api/finance-types';
import type { components } from '$lib/api/schema';
import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { FinancePageFilters } from '$lib/finance/filters';
import type { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import type { Fee, Student, StudentBilling } from '$lib/types/school';
import type { BillingPageSlice } from '../billing/lib/billing-helpers';
import type { FeesPageSlice } from '../fees/lib/fees-helpers';
import type { PaymentPageSlice } from '../payment/lib/payment-helpers';

interface Success { successMessage?: string }
type Action<Input> = (input: Input & Success) => Promise<boolean>;
interface Receipt { amount: number; paymentDate: string; method: PaymentMethod; reference?: string; notes?: string }
interface Page<T> { rows: T[]; total: number }
interface Scope { schoolId: string; academicYearId: string }
interface ChargeAction { chargeId: string; reason: string }
type FeeInput = Pick<Fee, 'name' | 'shortName' | 'amount' | 'category' | 'billingTerms'> & {
	description?: string | null;
	autoBilling?: Fee['autoBilling'];
};
interface WorkspacePort {
	identity: () => string;
	key: (part: string) => string;
	scope: () => Scope;
	versions: (families: readonly EntityVersionKey[]) => Pick<RouteVersionSnapshot, 'hasLoaded' | 'isStale' | 'markLoaded'>;
}
interface FeeAssignments {
	enroll: (input: { id?: string; studentId: string; catalogServiceId: string; priceOverride?: number; dueDate?: string } & Success) => Promise<string | null>;
	enrollMany: Action<{ catalogServiceId: string; studentIds: readonly string[]; priceOverride?: number; dueDate?: string }>;
}
interface Documents {
	issue: (input: Omit<RequestDocumentIssuanceInput, 'requestId' | 'locale'> & Partial<Pick<RequestDocumentIssuanceInput, 'requestId' | 'locale'>> & Success & {
		openWhenReady?: boolean;
		onError?: (message: string) => void;
	}) => Promise<DocumentIssuance | null>;
}

export interface FeePort extends WorkspacePort, FeeAssignments {
	currency: () => string;
	catalog: (scope: Scope) => Promise<Fee[]>;
	fee: (id: string) => Promise<Fee | null>;
	overview: (id?: string) => Promise<FinanceOverview>;
	create: (input: FeeInput & Success & { currency?: string; status: 'active' }) => Promise<string | null>;
	update: Action<FeeInput & { id: string }>;
	activate: Action<{ id: string }>;
	archive: Action<{ id: string }>;
}

export interface BillingPort extends WorkspacePort, FeeAssignments, Documents {
	catalog: FeePort['catalog'];
	bills: (filters: FinancePageFilters, offset?: number) => Promise<Page<StudentBilling>>;
	exportBills: (filters: FinancePageFilters) => Promise<StudentBilling[]>;
	detail: (id: string) => Promise<StudentBilling | null>;
	enrollment: (id: string) => Promise<components['schemas']['StudentServiceEnrollment'] | null>;
	history: (input: { accountId: string }) => Promise<PaymentSettlementHistory | null>;
	waive: Action<ChargeAction & { waiverAmount?: number }>;
	cancel: Action<ChargeAction>;
	adjust: Action<ChargeAction & { adjustmentAmount: number }>;
	preview: (input: { accountId: string; allocation: AllocationPlan }) => Promise<AllocationPreview | null>;
	allocate: Action<{ id?: string; accountId: string; allocation: AllocationPlan }>;
	reverseAllocation: Action<{ allocationId: string }>;
	record: Action<Receipt & { studentId: string; accountId?: string; academicYearId?: string; allocation?: AllocationPlan }>;
	issueBatch: (input: {
		templateKey: DocumentTemplateKey;
		items: RequestDocumentIssuanceBatchItem[];
		locale?: RequestDocumentIssuanceInput['locale'];
		academicYearId?: string;
	} & Success) => Promise<{ items: { sourceId: string; status: string; issuanceId?: string; failureCode?: string }[] } | null>;
}

export interface LedgerPort extends WorkspacePort, Documents {
	receipts: (filters: FinancePageFilters, offset?: number) => Promise<Page<FinancePayment>>;
	exportReceipts: (filters: FinancePageFilters) => Promise<FinancePayment[]>;
	accounts: (scope: Scope) => Promise<StudentYearAccountView[]>;
	students: (ids: string[], year: string) => Promise<Student[]>;
	refund: Action<Receipt & { id?: string; accountId: string }>;
	reverse: Action<{ paymentId: string; reverseAllocationIds?: readonly string[] }>;
}

export async function feeCatalog(port: FeePort): Promise<FeesPageSlice> {
	const scope = port.scope();
	return { fees: scope.schoolId && scope.academicYearId ? await port.catalog(scope) : [] };
}

export async function billingList(port: BillingPort, filters: FinancePageFilters): Promise<BillingPageSlice> {
	const scope = port.scope();
	if (!scope.schoolId || !scope.academicYearId)
		return { fees: [], billing: [], students: [], accounts: [] };
	const [fees, result] = await Promise.all([port.catalog(scope), port.bills(filters)]);
	const accounts = result.rows.flatMap(row => row.accountId
		? [{
				id: row.accountId,
				studentId: row.studentId,
				academicYearId: row.academicYearId,
				currency: row.currency,
				availableBalance: row.availableCredit ?? 0,
			}]
		: []);
	return { fees, billing: result.rows, total: result.total, students: [], accounts };
}

export async function billDetails(port: BillingPort, id: string, current: () => boolean) {
	const billing = await port.detail(id);
	const enrollment = billing?.enrollmentId && current() ? await port.enrollment(billing.enrollmentId) : null;
	if (billing && current()) {
		const account = await port.bills({ studentId: billing.studentId, due: 'outstanding' });
		billing.accountHasOpenCharges = account.total > 0;
	}
	return { billing, enrollment };
}

export async function paymentList(port: LedgerPort, filters: FinancePageFilters): Promise<PaymentPageSlice> {
	const scope = port.scope();
	if (!scope.schoolId || !scope.academicYearId)
		return { payments: [], students: [], accounts: [] };
	const { rows, total } = await port.receipts(filters);
	return { payments: rows, total, students: [], accounts: [] };
}

export async function refundContext(port: LedgerPort, current: () => boolean) {
	const scope = port.scope();
	const accounts = await port.accounts(scope);
	if (!current())
		return null;
	const students = await port.students([...new Set(accounts.map(row => row.studentId))], scope.academicYearId);
	return current() ? { accounts, students } : null;
}

export function appendUnique<T extends { id: string }>(rows: T[], more: T[]) {
	const seen = new Set(rows.map(row => row.id));
	const result = [...rows];
	for (const row of more) {
		if (!seen.has(row.id)) {
			result.push(row);
			seen.add(row.id);
		}
	}
	return result;
}
