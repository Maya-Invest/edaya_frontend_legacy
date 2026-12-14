import type { PaymentService } from '$lib/application/payment';
import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { LedgerPort } from '../application/finance';
import type { PaymentPageSlice } from './lib/payment-helpers';
import { billingFilters } from '$lib/finance/filters';
import { FinancePaymentDraft } from '$lib/finance/payment-draft.svelte';
import { getContext, setContext } from 'svelte';
import { appendUnique, paymentList, refundContext } from '../application/finance';
import { queryPaymentListPage } from './lib/payment-queries';

const PAYMENT_VERSION_FAMILIES = ['billing', 'students', 'payments'] as const satisfies readonly EntityVersionKey[];

const PAYMENT_PAGE_STATE_KEY = Symbol('payment-page-state');

export type { PaymentPageSlice };

export class PaymentPageState {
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
		const data = await paymentList(this.port, billingFilters(url));
		signal?.throwIfAborted();
		if (signal && (!current() || key !== this.financeReadKey('list')))
			throw new DOMException('Scope changed', 'AbortError');
		return data;
	}

	readonly paymentDraft: FinancePaymentDraft;
	performRequestDocumentIssuance = (...args: Parameters<LedgerPort['issue']>) => this.port.issue(...args);
	performRefundAvailableBalance = (...args: Parameters<LedgerPort['refund']>) => this.port.refund(...args);
	performReversePayment = (...args: Parameters<LedgerPort['reverse']>) => this.port.reverse(...args);
	readPaymentsPage = (...args: Parameters<LedgerPort['receipts']>) => this.port.receipts(...args);
	readAllPayments = (...args: Parameters<LedgerPort['exportReceipts']>) => this.port.exportReceipts(...args);

	private sliceValue = $state<{ scope: string; value: PaymentPageSlice } | null>(null);
	get slice() {
		const current = this.sliceValue;
		return current && current.scope === this.port.identity() ? current.value : null;
	}

	private set slice(value: PaymentPageSlice | null) {
		this.sliceValue = value ? { scope: this.port.identity(), value } : null;
	}

	constructor(private readonly getUrl: () => URL, service: PaymentService, private readonly port: LedgerPort) {
		this.versions = port.versions(PAYMENT_VERSION_FAMILIES);
		this.paymentDraft = new FinancePaymentDraft(service);
	}

	dispose() {
		this.disposed = true;
		this.paymentDraft.dispose();
		this.clear();
	}

	loadingMore = $state(false);
	moreError = $state(false);
	refundLoading = $state(false);
	refundError = $state(false);
	async loadRefundContext() {
		const key = this.financeReadKey('refund');
		const generation = ++this.refundGeneration;
		const active = this.current();
		const current = () => active() && key === this.financeReadKey('refund') && generation === this.refundGeneration;
		this.refundLoading = true;
		this.refundError = false;
		try {
			const result = await refundContext(this.port, current);
			if (result && current() && this.slice)
				this.slice = { ...this.slice, ...result };
		}
		catch {
			if (current())
				this.refundError = true;
		}
		finally {
			if (generation === this.refundGeneration)
				this.refundLoading = false;
		}
	}

	private refundGeneration = 0;

	private moreRequest = 0;
	private offset = 0;

	async loadMore() {
		if (this.disposed || this.loadingMore || !this.slice || this.payments.length >= (this.slice.total ?? 0))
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
			const next = await this.port.receipts(filters, this.offset);
			if (!current())
				return;
			const payments = appendUnique(initial.payments, next.rows);
			this.offset += next.rows.length;
			const remaining = next.rows.length ? Math.max(0, next.total - this.offset) : 0;
			this.slice = { ...initial, payments, total: payments.length + remaining };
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

	private readonly versions;

	applySlice(data: PaymentPageSlice) {
		if (this.disposed)
			return;
		this.slice = data;
		this.offset = data.payments.length;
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
	}

	get students() {
		return this.slice?.students ?? [];
	}

	get payments() {
		return this.slice?.payments ?? [];
	}

	get accounts() {
		return this.slice?.accounts ?? [];
	}

	queryListPage() {
		return queryPaymentListPage(this);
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
}

export function setPaymentPageState(state: PaymentPageState) {
	setContext(PAYMENT_PAGE_STATE_KEY, state);
}

export function getPaymentPageState() {
	return getContext<PaymentPageState>(PAYMENT_PAGE_STATE_KEY);
}
