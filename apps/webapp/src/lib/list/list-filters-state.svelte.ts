import { schedule } from '$lib/composition/schedule';
import { onDestroy } from 'svelte';

export function listHref(url: URL): string {
	return `${url.pathname}${url.search}`;
}

function filtersEqual<T extends Record<string, string>>(left: T, right: T): boolean {
	for (const key of Object.keys(left)) {
		if (left[key as keyof T] !== right[key as keyof T]) {
			return false;
		}
	}
	return true;
}

export interface ListFiltersSyncConfig<T extends Record<string, string>> {
	getUrl: () => URL;
	write: (url: URL, values: T) => string;
	goto: (href: string) => void;
	debounceMs?: number;
	schedule?: (callback: () => void, delay: number) => () => void;
	/** Route owners that provide explicit teardown may instantiate outside a component. */
	manualDisposal?: boolean;
}

export class ListFiltersState<T extends Record<string, string>> {
	values = $state<T>({} as T);
	ready = $state(false);

	private cancelPending?: () => void;

	constructor(
		private readonly config: ListFiltersSyncConfig<T>,
		readInitial?: () => T,
	) {
		if (readInitial) {
			this.values = { ...readInitial() };
			this.ready = true;
		}
		if (!config.manualDisposal)
			onDestroy(() => this.dispose());
	}

	dispose() {
		this.cancelPending?.();
		this.cancelPending = undefined;
	}

	restore(next: T) {
		this.cancelPending?.();
		this.cancelPending = undefined;
		this.hydrate(next);
	}

	hydrate(next: T) {
		if (this.ready && filtersEqual(this.values, next)) {
			return;
		}
		// Debounced URL sync can lag behind in-memory edits — keep local values until it flushes.
		if (this.ready && this.cancelPending !== undefined) {
			const merged = { ...next, ...this.values };
			if (!filtersEqual(this.values, merged)) {
				this.values = merged;
			}
			return;
		}
		this.values = { ...next };
		this.ready = true;
	}

	setField<K extends keyof T>(key: K, value: T[K]) {
		this.values = { ...this.values, [key]: value };
		this.scheduleSync();
	}

	patch(partial: Partial<T>) {
		this.values = { ...this.values, ...partial };
		this.scheduleSync();
	}

	/** Apply filter edits and flush to the URL immediately (sort, facet selects). */
	patchImmediate(partial: Partial<T>) {
		if (!this.ready) {
			return;
		}
		this.values = { ...this.values, ...partial };
		this.cancelPending?.();
		this.cancelPending = undefined;
		this.syncNow();
	}

	scheduleSync() {
		if (!this.ready) {
			return;
		}
		this.cancelPending?.();
		this.cancelPending = (this.config.schedule ?? schedule)(() => {
			this.cancelPending = undefined;
			this.syncNow();
		}, this.config.debounceMs ?? 400);
	}

	syncNow() {
		if (!this.ready) {
			return;
		}
		this.cancelPending?.();
		this.cancelPending = undefined;
		const currentUrl = this.config.getUrl();
		const href = this.config.write(currentUrl, this.values);
		if (href === listHref(currentUrl)) {
			return;
		}

		this.config.goto(href);
	}
}
