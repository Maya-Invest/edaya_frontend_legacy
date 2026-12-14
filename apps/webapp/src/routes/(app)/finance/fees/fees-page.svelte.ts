import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { Fee } from '$lib/types/school';
import type { FeePort } from '../application/finance';
import type { AutoBillingPort } from './application/auto-billing';
import type { FeesPageSlice } from './lib/fees-helpers';
import { resolvePageLoad } from '$lib/queries/page-status';
import { getContext, setContext } from 'svelte';
import { feeCatalog } from '../application/finance';
import { FeeAutoBillingState } from './lib/auto-billing-state.svelte';
import { queryFeesListPage } from './lib/fees-queries';

const FEES_VERSION_FAMILIES = ['fees', 'billing', 'payments'] as const satisfies readonly EntityVersionKey[];
const FEES_PAGE_STATE_KEY = Symbol('fees-page-state');
export type { FeesPageSlice };
export class FeesPageState {
    private disposed = false;
    private generation = 0;
    private listRequest = 0;
    financeReadKey = (part: string) => this.port.key(part);

    private current() {
        const generation = this.generation;
        const identity = this.port.identity();
        return () => !this.disposed && generation === this.generation && identity === this.port.identity();
    }

    async loadList(_url?: URL, signal?: AbortSignal) {
        const current = this.current();
        const key = this.financeReadKey('list');
        const data = await feeCatalog(this.port);
        signal?.throwIfAborted();
        if (signal && (!current() || key !== this.financeReadKey('list')))
            throw new DOMException('Scope changed', 'AbortError');
        return data;
    }

    drawerReadyId = $state<string | null>(null);
    readonly autoBilling: FeeAutoBillingState;
    constructor(autoBilling: AutoBillingPort, private readonly port: FeePort) {
        this.versions = port.versions(FEES_VERSION_FAMILIES);
        this.autoBilling = new FeeAutoBillingState(autoBilling);
    }

    dispose() {
        this.disposed = true;
        this.autoBilling.dispose();
        this.clear();
    }

    autoBillingFeeId = $state<string | null>(null);
    private sliceValue = $state<{ scope: string; value: FeesPageSlice } | null>(null);
    get slice() {
        const current = this.sliceValue;
        return current && current.scope === this.port.identity() ? current.value : null;
    }

    private set slice(value: FeesPageSlice | null) {
        this.sliceValue = value ? { scope: this.port.identity(), value } : null;
    }

    private detailValue = $state<{ scope: string; value: Fee } | null>(null);
    get detail() {
        const current = this.detailValue;
        return current && current.scope === this.port.identity() ? current.value : null;
    }

    private set detail(value: Fee | null) {
        this.detailValue = value ? { scope: this.port.identity(), value } : null;
    }

    get billing() {
        return [];
    }

    studentFor(_id: string): undefined {
        return undefined;
    }

    async enrollStudent(input: Parameters<FeePort['enroll']>[0]) {
        return this.port.enroll(input);
    }

    async enrollStudents(input: Parameters<FeePort['enrollMany']>[0]) {
        return this.port.enrollMany(input);
    }

    queryDetail(id: () => string) {
        return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
            empty: () => ({ fee: null as Fee | null }),
            load: async (signal) => {
                const year = this.port.scope().academicYearId;
                const current = this.current();
                const feeId = id();
                const fee = await this.port.fee(feeId);
                signal.throwIfAborted();
                if (!current() || id() !== feeId)
                    throw new DOMException('Scope changed', 'AbortError');
                if (fee?.academicYearId !== year)
                    throw new Error('Fee not found');
                this.detail = fee;
                return { fee };
            },
            hasItems: data => Boolean(data.fee),
        }, request);
    }

    private readonly versions;
    applySlice(data: FeesPageSlice) {
        if (this.disposed)
            return;
        this.slice = data;
        this.listRequest++;
        this.versions.markLoaded();
    }

    clear() {
        this.drawerReadyId = null;
        this.slice = null;
        this.generation++;
        this.listRequest++;
        this.detail = null;
        this.autoBillingFeeId = null;
    }

    get fees() {
        const fees = this.slice?.fees ?? [];
        return this.detail && !fees.some(fee => fee.id === this.detail?.id) ? [...fees, this.detail] : fees;
    }

    feeFor(id: string) {
        return this.detail?.id === id ? this.detail : this.fees.find(fee => fee.id === id);
    }

    appendFee(fee: Fee) {
        if (!this.slice) {
            return;
        }
        this.slice = {
            ...this.slice,
            fees: [fee, ...this.slice.fees.filter(entry => entry.id !== fee.id)],
        };
    }

    patchFee(id: string, patch: Partial<Fee>) {
        if (this.detail?.id === id)
            this.detail = { ...this.detail, ...patch };
        if (!this.slice) {
            return;
        }
        this.slice = {
            ...this.slice,
            fees: this.slice.fees.map(fee => fee.id === id ? { ...fee, ...patch } : fee),
        };
    }

    removeFee(id: string) {
        if (!this.slice) {
            return;
        }
        this.slice = {
            ...this.slice,
            fees: this.slice.fees.filter(fee => fee.id !== id),
        };
    }

    queryOverview(feeId?: string) {
        return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
            empty: () => ({ overview: null as Awaited<ReturnType<FeePort['overview']>> | null }),
            load: async (signal) => {
                const overview = await this.port.overview(feeId);
                signal.throwIfAborted();
                return { overview };
            },
            hasItems: () => true,
        }, request);
    }

    queryListPage() {
        return queryFeesListPage(this);
    }

    async refreshSlice() {
        if (this.disposed)
            return;
        const key = this.financeReadKey('fees');
        const current = this.current();
        const request = ++this.listRequest;
        const data = await this.loadList();
        if (current() && request === this.listRequest && key === this.financeReadKey('fees'))
            this.applySlice(data);
    }

    async invalidateIfStale() {
        if (!this.versions.hasLoaded() || !this.versions.isStale()) {
            return;
        }
        await this.refreshSlice();
    }

    async createFee(input: {
        name: string;
        shortName?: string;
        description?: string | null;
        billingTerms?: Fee['billingTerms'];
        category: Fee['category'];
        amount: number;
        currency?: string;
        autoBilling?: Fee['autoBilling'];
        successMessage?: string;
    }): Promise<string | null> {
        const current = this.current();
        const id = await this.port.create({
            name: input.name,
            shortName: input.shortName,
            description: input.description,
            billingTerms: input.billingTerms,
            category: input.category,
            amount: input.amount,
            currency: input.currency,
            autoBilling: input.autoBilling,
            status: 'active',
            successMessage: input.successMessage,
        });
        if (!current())
            return null;
        if (id) {
            if (input.autoBilling && input.autoBilling.mode !== 'off')
                this.autoBillingFeeId = id;
            this.appendFee({
                id,
                name: input.name.trim(),
                shortName: input.shortName,
                description: input.description ?? undefined,
                billingTerms: input.billingTerms,
                category: input.category,
                amount: input.amount,
                currency: input.currency?.trim() || this.port.currency(),
                status: 'active',
                autoBilling: input.autoBilling ?? { mode: 'off' },
                installmentCount: input.billingTerms?.installments?.length ?? 0,
            });
        }
        return id;
    }

    async updateFee(input: {
        feeId: string;
        name: string;
        shortName?: string;
        description?: string | null;
        billingTerms?: Fee['billingTerms'];
        category: Fee['category'];
        amount: number;
        autoBilling?: Fee['autoBilling'];
        successMessage?: string;
    }): Promise<boolean> {
        const previous = this.feeFor(input.feeId);
        const current = this.current();
        const ok = await this.port.update({
            id: input.feeId,
            name: input.name,
            shortName: input.shortName,
            description: input.description,
            billingTerms: input.billingTerms,
            category: input.category,
            amount: input.amount,
            autoBilling: input.autoBilling,
            successMessage: input.successMessage,
        });
        if (!current())
            return false;
        if (ok) {
            if ((input.autoBilling ?? previous?.autoBilling)?.mode !== 'off')
                this.autoBillingFeeId = input.feeId;
            this.patchFee(input.feeId, {
                name: input.name.trim(),
                shortName: input.shortName,
                description: input.description ?? undefined,
                billingTerms: input.billingTerms,
                category: input.category,
                amount: input.amount,
                autoBilling: input.autoBilling ?? previous?.autoBilling,
            });
        }
        return ok;
    }

    async activateFee(input: {
        feeId: string;
        successMessage?: string;
    }): Promise<boolean> {
        const current = this.current();
        const ok = await this.port.activate({
            id: input.feeId,
            successMessage: input.successMessage,
        });
        if (!current())
            return false;
        if (ok) {
            this.patchFee(input.feeId, { status: 'active' });
            if (this.feeFor(input.feeId)?.autoBilling.mode !== 'off')
                this.autoBillingFeeId = input.feeId;
        }
        return ok;
    }

    async archiveFee(input: {
        feeId: string;
        successMessage?: string;
    }): Promise<boolean> {
        const current = this.current();
        const ok = await this.port.archive({
            id: input.feeId,
            successMessage: input.successMessage,
        });
        if (!current())
            return false;
        if (ok) {
            this.patchFee(input.feeId, { status: 'archived' });
        }
        return ok;
    }
}
export function setFeesPageState(state: FeesPageState) {
    setContext(FEES_PAGE_STATE_KEY, state);
}
export function getFeesPageState() {
    return getContext<FeesPageState>(FEES_PAGE_STATE_KEY);
}
