import type { AllocationPlan, PaymentMethod } from '$lib/api/finance-types';
import type { components } from '$lib/api/schema';
import type { PaymentService } from '$lib/application/payment';
import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { StudentBilling } from '$lib/types/school';
import type { BillingPort } from '../application/finance';
import type { BillingPageSlice } from './lib/billing-helpers';
import { billingFilters } from '$lib/finance/filters';
import { FinancePaymentDraft } from '$lib/finance/payment-draft.svelte';
import { resolvePageLoad } from '$lib/queries/page-status';
import { getContext, setContext } from 'svelte';
import { appendUnique, billingList, billDetails } from '../application/finance';
import { billingDetailIdFromUrl } from './lib/billing-helpers';
import { queryBillingListPage } from './lib/billing-queries';

const BILLING_VERSION_FAMILIES = ['fees', 'billing', 'students', 'payments'] as const satisfies readonly EntityVersionKey[];
const BILLING_PAGE_STATE_KEY = Symbol('billing-page-state');
export type { BillingPageSlice };
export class BillingPageState {
    private disposed = false;
    private generation = 0;
    private listRequest = 0;
    financeReadKey = (part: string) => this.port.key(part);

    private current() {
        const generation = this.generation;
        const identity = this.port.identity();
        return () => !this.disposed && generation === this.generation && identity === this.port.identity();
    }

    async loadList(url: URL, signal?: AbortSignal) {
        const current = this.current();
        const key = this.financeReadKey('list');
        const data = await billingList(this.port, billingFilters(url));
        signal?.throwIfAborted();
        if (signal && (!current() || key !== this.financeReadKey('list')))
            throw new DOMException('Scope changed', 'AbortError');
        return data;
    }

    readonly paymentDraft: FinancePaymentDraft;
    performRequestDocumentIssuance = (...args: Parameters<BillingPort['issue']>) => this.port.issue(...args);
    loadSettlementHistory = (...args: Parameters<BillingPort['history']>) => this.port.history(...args);
    performWaiveStudentCharge = (...args: Parameters<BillingPort['waive']>) => this.port.waive(...args);
    performCancelStudentCharge = (...args: Parameters<BillingPort['cancel']>) => this.port.cancel(...args);
    performAdjustStudentCharge = (...args: Parameters<BillingPort['adjust']>) => this.port.adjust(...args);
    performPreviewAccountAllocationQuery = (...args: Parameters<BillingPort['preview']>) => this.port.preview(...args);
    performAllocateAccountBalance = (...args: Parameters<BillingPort['allocate']>) => this.port.allocate(...args);
    performReverseAllocation = (...args: Parameters<BillingPort['reverseAllocation']>) => this.port.reverseAllocation(...args);
    performRequestDocumentIssuanceBatch = (...args: Parameters<BillingPort['issueBatch']>) => this.port.issueBatch(...args);
    readAllBilling = (...args: Parameters<BillingPort['exportBills']>) => this.port.exportBills(...args);

    private sliceValue = $state<{ scope: string; value: BillingPageSlice } | null>(null);
    get slice() {
        const current = this.sliceValue;
        return current && current.scope === this.port.identity() ? current.value : null;
    }

    private set slice(value: BillingPageSlice | null) {
        this.sliceValue = value ? { scope: this.port.identity(), value } : null;
    }

    private detailValue = $state<{ scope: string; value: StudentBilling } | null>(null);
    get detail() {
        const current = this.detailValue;
        return current && current.scope === this.port.identity() ? current.value : null;
    }

    private set detail(value: StudentBilling | null) {
        this.detailValue = value ? { scope: this.port.identity(), value } : null;
    }

    private serviceEnrollmentValue = $state<{ scope: string; value: components['schemas']['StudentServiceEnrollment'] } | null>(null);
    get serviceEnrollment() {
        const current = this.serviceEnrollmentValue;
        return current && current.scope === this.port.identity() ? current.value : null;
    }

    private set serviceEnrollment(value: components['schemas']['StudentServiceEnrollment'] | null) {
        this.serviceEnrollmentValue = value ? { scope: this.port.identity(), value } : null;
    }

    enrollmentFor(id: string) {
        return this.serviceEnrollment?.id === id ? this.serviceEnrollment : null;
    }

    queryDetail() {
        return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
            empty: () => ({ billing: null as StudentBilling | null }),
            load: async (signal) => {
                const key = this.financeReadKey('detail');
                const active = this.current();
                const current = () => active() && !signal.aborted && key === this.financeReadKey('detail');
                const { billing, enrollment } = await billDetails(this.port, billingDetailIdFromUrl(url) ?? '', current);
                signal.throwIfAborted();
                if (current()) {
                    this.detail = billing;
                    this.serviceEnrollment = enrollment;
                }
                return { billing };
            },
            hasItems: data => Boolean(data.billing),
        }, request);
    }

    private historyCache: {
        key: string;
        history: Awaited<ReturnType<BillingPort['history']>>;
    } | null = null;

    queryHistory(accountId: () => string) {
        return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
            empty: () => ({ history: null as Awaited<ReturnType<BillingPort['history']>> }),
            load: async (signal) => {
                const id = accountId();
                const active = this.current();
                const key = this.financeReadKey(`history:${id}`);
                if (this.historyCache?.key === key)
                    return { history: this.historyCache.history };
                const history = id ? await this.loadSettlementHistory({ accountId: id }) : null;
                signal.throwIfAborted();
                if (id && !history)
                    throw new Error('History unavailable');
                if (active() && id === accountId() && key === this.financeReadKey(`history:${id}`))
                    this.historyCache = { key, history };
                return { history };
            },
            hasItems: () => true,
        }, request);
    }

    private readonly versions;
    constructor(private readonly getUrl: () => URL, service: PaymentService, private readonly port: BillingPort) {
        this.versions = port.versions(BILLING_VERSION_FAMILIES);
        this.paymentDraft = new FinancePaymentDraft(service);
    }

    dispose() {
        this.disposed = true;
        this.paymentDraft.dispose();
        this.clear();
    }

    applySlice(data: BillingPageSlice) {
        if (this.disposed)
            return;
        this.slice = data;
        this.offset = data.billing.length;
        this.moreError = false;
        this.loadingMore = false;
        this.listRequest++;
        this.versions.markLoaded();
    }

    clear() {
        this.slice = null;
        this.loadingMore = false;
        this.moreError = false;
        this.offset = 0;
        this.generation++;
        this.listRequest++;
        this.detail = null;
        this.serviceEnrollment = null;
        this.historyCache = null;
    }

    get fees() {
        return this.slice?.fees ?? [];
    }

    get billing() {
        return this.slice?.billing ?? [];
    }

    get students() {
        return this.slice?.students ?? [];
    }

    get accounts() {
        return this.slice?.accounts ?? [];
    }

    get selectedId() {
        return billingDetailIdFromUrl(this.getUrl());
    }

    get selected() {
        return this.selectedBilling(this.selectedId);
    }

    selectedBilling(id?: string) {
        if (!id) {
            return undefined;
        }
        return this.detail?.id === id ? this.detail : this.billing.find(entry => entry.id === id);
    }

    feeFor(id: string) {
        return this.fees.find(fee => fee.id === id);
    }

    studentFor(id: string) {
        return this.students.find(student => student.id === id);
    }

    accountForStudent(studentId: string) {
        const account = this.accounts.find(account => account.studentId === studentId);
        if (this.detail?.studentId === studentId && this.detail.accountId)
            return { id: this.detail.accountId, studentId, academicYearId: this.detail.academicYearId, currency: this.detail.currency, availableBalance: this.detail.availableCredit ?? 0 };
        return account;
    }

    appendBilling(record: StudentBilling) {
        if (!this.slice) {
            return;
        }
        this.slice = {
            ...this.slice,
            billing: [record, ...this.slice.billing.filter(entry => entry.id !== record.id)],
        };
    }

    queryListPage() {
        return queryBillingListPage(this);
    }

    loadingMore = $state(false);
    moreError = $state(false);
    private moreRequest = 0;
    private offset = 0;

    async loadMore() {
        if (this.disposed || this.loadingMore || !this.slice || this.billing.length >= (this.slice.total ?? 0))
            return;
        const filters = billingFilters(this.getUrl());
        const key = this.financeReadKey(JSON.stringify(filters));
        const active = this.current();
        const initial = this.slice;
        const request = ++this.moreRequest;
        const current = () => active() && initial === this.slice && key === this.financeReadKey(JSON.stringify(billingFilters(this.getUrl())));
        this.loadingMore = true;
        this.moreError = false;
        try {
            const next = await this.port.bills(filters, this.offset);
            if (!current())
                return;
            const billing = appendUnique(initial.billing, next.rows);
            this.offset += next.rows.length;
            const remaining = next.rows.length ? Math.max(0, next.total - this.offset) : 0;
            this.slice = { ...initial, billing, total: billing.length + remaining };
        }
        catch {
            if (current())
                this.moreError = true;
        }
        finally {
            if (request === this.moreRequest)
                this.loadingMore = false;
        }
    }

    async refreshSlice() {
        if (this.disposed)
            return;
        const key = this.financeReadKey(JSON.stringify(billingFilters(this.getUrl())));
        const current = this.current();
        const request = ++this.listRequest;
        const data = await this.loadList(this.getUrl());
        if (current() && request === this.listRequest && key === this.financeReadKey(JSON.stringify(billingFilters(this.getUrl()))))
            this.applySlice(data);
    }

    async invalidateIfStale() {
        if (!this.versions.hasLoaded() || !this.versions.isStale()) {
            return;
        }
        await this.refreshSlice();
    }

    async enrollStudent(input: {
        studentId: string;
        catalogServiceId: string;
        priceOverride?: number;
        dueDate?: string;
        successMessage?: string;
    }): Promise<string | null> {
        const current = this.current();
        const id = await this.port.enroll({
            studentId: input.studentId,
            catalogServiceId: input.catalogServiceId,
            priceOverride: input.priceOverride,
            dueDate: input.dueDate,
            successMessage: input.successMessage,
        });
        if (!current())
            return null;
        if (id) {
            await this.refreshSlice();
        }
        return id;
    }

    async enrollStudents(input: {
        catalogServiceId: string;
        studentIds: readonly string[];
        priceOverride?: number;
        dueDate?: string;
        successMessage?: string;
    }): Promise<boolean> {
        const current = this.current();
        const ok = await this.port.enrollMany({
            catalogServiceId: input.catalogServiceId,
            studentIds: input.studentIds,
            priceOverride: input.priceOverride,
            dueDate: input.dueDate,
            successMessage: input.successMessage,
        });
        if (!current())
            return false;
        if (ok) {
            await this.refreshSlice();
        }
        return ok;
    }

    async recordPayment(input: {
        studentId: string;
        accountId?: string;
        amount: number;
        paymentDate: string;
        method: PaymentMethod;
        reference?: string;
        notes?: string;
        allocation?: AllocationPlan;
        successMessage?: string;
    }): Promise<boolean> {
        const current = this.current();
        const ok = await this.port.record({
            studentId: input.studentId,
            accountId: input.accountId,
            academicYearId: this.port.scope().academicYearId || undefined,
            amount: input.amount,
            paymentDate: input.paymentDate,
            method: input.method,
            reference: input.reference,
            notes: input.notes,
            allocation: input.allocation,
            successMessage: input.successMessage,
        });
        if (!current())
            return false;
        if (ok) {
            await this.refreshSlice();
        }
        return ok;
    }
}
export function setBillingPageState(state: BillingPageState) {
    setContext(BILLING_PAGE_STATE_KEY, state);
}
export function getBillingPageState() {
    return getContext<BillingPageState>(BILLING_PAGE_STATE_KEY);
}
