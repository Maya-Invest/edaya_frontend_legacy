import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { ReconciliationPort } from './application/reconciliation';
import type { ReconciliationPageSlice } from './lib/reconciliation-helpers';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { getContext, setContext } from 'svelte';
import { queryReconciliationPage } from './lib/reconciliation-queries';

const RECONCILIATION_VERSION_FAMILIES = ['billing', 'payments'] as const satisfies readonly EntityVersionKey[];

const RECONCILIATION_PAGE_STATE_KEY = Symbol('reconciliation-page-state');

export type { ReconciliationPageSlice };

export class ReconciliationPageState {
	slice = $state<ReconciliationPageSlice | null>(null);

	private readonly versions = new RouteVersionSnapshot(RECONCILIATION_VERSION_FAMILIES);

	private generation = 0;
	private disposed = false;

	constructor(private readonly port: ReconciliationPort) {}

	dispose() {
		this.disposed = true;
		this.clear();
	}

	applySlice(data: ReconciliationPageSlice) {
		this.slice = data;
		this.versions.markLoaded();
	}

	clear() {
		this.generation++;
		this.slice = null;
	}

	get reconciliation() {
		return this.slice?.reconciliation ?? null;
	}

	queryListPage() {
		return queryReconciliationPage(this);
	}

	async refreshSlice(signal?: AbortSignal): Promise<ReconciliationPageSlice> {
		signal?.throwIfAborted();
		if (this.disposed)
			return { reconciliation: null };
		const current = ++this.generation;
		const scope = this.port.identity();
		const data = { reconciliation: await this.port.read() };
		signal?.throwIfAborted();
		if (current !== this.generation || scope !== this.port.identity())
			return { reconciliation: null };
		this.applySlice(data);
		return data;
	}

	async invalidateIfStale() {
		if (!this.versions.isStale()) {
			return;
		}
		await this.refreshSlice();
	}
}

export function setReconciliationPageState(state: ReconciliationPageState) {
	setContext(RECONCILIATION_PAGE_STATE_KEY, state);
}

export function getReconciliationPageState() {
	return getContext<ReconciliationPageState>(RECONCILIATION_PAGE_STATE_KEY);
}
