import type { PersonalInbox } from './application/inbox';
import type { InboxPageSlice } from './lib/inbox-helpers';
import { getContext, setContext } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import { PAGE_SIZE } from './application/inbox';
import { inboxDeliveryIdFromUrl, inboxFiltersFromUrl } from './lib/inbox-helpers';
import { queryInboxListPage } from './lib/inbox-queries';

interface InboxDependencies extends PersonalInbox {
	versions: { markLoaded: () => void; isStale: () => boolean; hasLoaded: () => boolean };
}
const INBOX_PAGE_STATE_KEY = Symbol('inbox-page-state');
export type { InboxPageSlice };
export class InboxPageState {
	slice = $state<InboxPageSlice | null>(null);
	loadingMore = $state(false);
	loadMoreError = $state(false);
	markingRead = $state(false);
	private generation = 0;
	private listKey = '';
	private collectionKey(url: URL) {
		return JSON.stringify([this.service.identity(), inboxFiltersFromUrl(url)]);
	}

	loadSlice(url: URL) {
		const existing = this.slice && this.listKey === this.collectionKey(url) ? { deliveries: this.deliveries, total: this.total } : undefined;
		return this.service.load(url, existing);
	}

	private offset = $state(0);
	private identity = $state('');
	private lifetime = 0;
	private request = 0;
	constructor(
		private readonly getUrl: () => URL,
		private readonly service: InboxDependencies,
	) {}

	beginLoad(url: URL) {
		const request = ++this.request;
		const identity = this.service.identity();
		const href = url.href;
		return () => request === this.request && identity === this.service.identity() && href === this.getUrl().href;
	}

	applySlice(data: InboxPageSlice) {
		this.generation++;
		this.slice = data;
		if (this.listKey !== this.collectionKey(this.getUrl()))
			this.offset = data.deliveries.length;
		this.listKey = this.collectionKey(this.getUrl());
		this.identity = this.service.identity();
		this.loadMoreError = false;
		this.loadingMore = false;
		this.service.versions.markLoaded();
	}

	clear() {
		this.request++;
		this.lifetime++;
		this.loadingMore = this.markingRead = this.loadMoreError = false;
		this.generation++;
		this.slice = null;
		this.listKey = '';
		this.offset = 0;
		this.identity = '';
	}

	get deliveries() {
		return this.identity === this.service.identity() ? (this.slice?.deliveries ?? []) : [];
	}

	get total() {
		return this.identity === this.service.identity() ? (this.slice?.total ?? 0) : 0;
	}

	get subjectId() {
		return this.identity === this.service.identity() ? (this.slice?.subjectId ?? null) : null;
	}

	get selectedId() {
		return inboxDeliveryIdFromUrl(this.getUrl());
	}

	get selected() {
		return this.identity === this.service.identity() && this.slice?.selectedDelivery?.id === this.selectedId
			? this.slice?.selectedDelivery
			: undefined;
	}

	get hasMore() {
		return this.offset < this.total && !this.loadMoreError;
	}

	queryListPage() {
		return queryInboxListPage(this);
	}

	async refreshSlice() {
		const url = this.getUrl();
		const current = this.beginLoad(url);
		const data = await this.service.load(url, undefined, Math.max(PAGE_SIZE, this.offset));
		if (current()) {
			this.offset = data.deliveries.length;
			this.applySlice(data);
		}
	}

	async invalidateIfStale() {
		if (this.service.versions.hasLoaded() && this.service.versions.isStale())
			await this.refreshSlice();
	}

	async loadMore() {
		if (this.loadingMore || !this.hasMore || this.listKey !== this.collectionKey(this.getUrl()))
			return;
		const generation = this.generation;
		const identity = this.service.identity();
		const url = this.getUrl();
		this.loadingMore = true;
		try {
			const rows = await this.service.more(url, this.offset);
			if (generation !== this.generation || identity !== this.service.identity() || url.search !== this.getUrl().search)
				return;
			const seen = new SvelteSet(this.deliveries.map(row => row.id));
			if (this.slice) {
				this.slice = {
					...this.slice,
					deliveries: [
						...this.deliveries,
						...rows.filter((row) => {
							if (seen.has(row.id))
								return false;
							seen.add(row.id);
							return true;
						}),
					],
				};
			}
			this.offset += rows.length || this.total;
		}
		catch {
			if (generation === this.generation && identity === this.service.identity() && url.search === this.getUrl().search)
				this.loadMoreError = true;
		}
		finally {
			if (generation === this.generation)
				this.loadingMore = false;
		}
	}

	async markDeliveryRead(deliveryId: string): Promise<boolean> {
		if (this.markingRead || this.selected?.id !== deliveryId || this.selected.status !== 'sent')
			return false;
		this.markingRead = true;
		const identity = this.service.identity();
		const lifetime = this.lifetime;
		const current = () => lifetime === this.lifetime && identity === this.service.identity();
		try {
			const result = await this.service.read(deliveryId, current, async (row) => {
				if (!current())
					return;
				if (this.slice && this.selectedId === deliveryId)
					this.slice = { ...this.slice, selectedDelivery: row };
				await this.refreshSlice();
			});
			return current() && result;
		}
		finally {
			if (this.lifetime === lifetime)
				this.markingRead = false;
		}
	}
}
export function setInboxPageState(state: InboxPageState) {
	setContext(INBOX_PAGE_STATE_KEY, state);
}
export function getInboxPageState() {
	return getContext<InboxPageState>(INBOX_PAGE_STATE_KEY);
}
