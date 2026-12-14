import type { BillingPort, FeePort, LedgerPort } from '../application/finance';
import { academicContext } from '$lib/academic/context.svelte';
import { catalogServicesEntity } from '$lib/api/finance-client';
import { listCatalogServices, listYearAccounts, loadPaymentSettlementHistory, loadStudentsByIds, mapFees } from '$lib/api/finance-data';
import { financeReadKey, readAllBilling, readAllPayments, readBillingDetail, readBillingPage, readFinanceOverview, readPaymentsPage } from '$lib/api/finance-workspace';
import { adjustStudentChargeMutation, allocateAccountBalanceMutation, cancelStudentChargeMutation, previewAccountAllocationQuery, refundAvailableBalanceMutation, reverseAllocationMutation, reversePaymentMutation, waiveStudentChargeMutation } from '$lib/api/mutations/billing-ops.mutations';
import { enrollStudentInServiceMutation, enrollStudentsInServiceMutation, recordPaymentMutation } from '$lib/api/mutations/billing.mutations';
import { requestDocumentIssuanceBatchMutation, requestDocumentIssuanceMutation } from '$lib/api/mutations/documents.mutations';
import { activateCatalogServiceMutation, archiveCatalogServiceMutation, createCatalogServiceMutation, updateCatalogServiceMutation } from '$lib/api/mutations/fee.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';

const workspace = {
	identity: schoolScopeIdentity,
	key: financeReadKey,
	scope: () => ({ schoolId: authSession.schoolId ?? academicContext.schools[0]?.id ?? '', academicYearId: academicContext.yearId }),
	versions: families => new RouteVersionSnapshot(families),
} satisfies Pick<FeePort, 'identity' | 'key' | 'scope' | 'versions'>;

const assignments = {
	enroll: enrollStudentInServiceMutation,
	enrollMany: enrollStudentsInServiceMutation,
	catalog: scope => listCatalogServices(getBrowserSchoolClient(), scope),
} satisfies Pick<FeePort, 'enroll' | 'enrollMany' | 'catalog'>;

export const fees: FeePort = {
	...workspace,
	...assignments,
	currency: () => authSession.school?.financeCurrency ?? '',
	fee: async id => mapFees([await catalogServicesEntity(getBrowserSchoolClient()).get(id)])[0] ?? null,
	overview: readFinanceOverview,
	create: createCatalogServiceMutation,
	update: updateCatalogServiceMutation,
	activate: activateCatalogServiceMutation,
	archive: archiveCatalogServiceMutation,
};

export const billing: BillingPort = {
	...workspace,
	...assignments,
	bills: readBillingPage,
	exportBills: readAllBilling,
	detail: readBillingDetail,
	enrollment: id => getBrowserSchoolClient().entities.studentServiceEnrollments.get(id),
	history: input => loadPaymentSettlementHistory(getBrowserSchoolClient(), input),
	issue: requestDocumentIssuanceMutation,
	issueBatch: requestDocumentIssuanceBatchMutation,
	waive: waiveStudentChargeMutation,
	cancel: cancelStudentChargeMutation,
	adjust: adjustStudentChargeMutation,
	preview: previewAccountAllocationQuery,
	allocate: allocateAccountBalanceMutation,
	reverseAllocation: reverseAllocationMutation,
	record: recordPaymentMutation,
};

export const ledger: LedgerPort = {
	...workspace,
	receipts: readPaymentsPage,
	exportReceipts: readAllPayments,
	accounts: scope => listYearAccounts(getBrowserSchoolClient(), scope),
	students: (ids, year) => loadStudentsByIds(getBrowserSchoolClient(), ids, year),
	issue: requestDocumentIssuanceMutation,
	refund: refundAvailableBalanceMutation,
	reverse: reversePaymentMutation,
};
