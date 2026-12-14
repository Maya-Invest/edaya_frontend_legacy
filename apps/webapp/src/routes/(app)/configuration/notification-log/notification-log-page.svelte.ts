import type { components } from '$lib/api/schema';
import type { NotificationLogPort } from './application/notification-log';
import { getContext, setContext } from 'svelte';
import { notificationLogFilters, notificationLogRequest } from './lib/notification-log-filters';
import { notificationLogDetailIdFromPathname } from './lib/notification-log-paths';

export type NotificationDeliveryRow = components['schemas']['NotificationDeliveryListResponse']['items'][number];
export type NotificationDeliveryInspection = components['schemas']['NotificationDeliveryInspectionResponse'];
export type NotificationDetailStatus = 'idle' | 'loading' | 'ready' | 'error' | 'denied' | 'not_found';

export const NOTIFICATION_LOG_PAGE_SIZE = 50;

const NOTIFICATION_LOG_PAGE_STATE_KEY = Symbol('notification-log-page-state');

function isAbort(error: unknown): boolean {
	return error instanceof DOMException && error.name === 'AbortError';
}

/**
 * Owns the school's delivery log: one query generation of loaded batches, and the drawer's inspection read.
 * Read-only: nothing here sends, retries or changes a delivery.
 */
export class NotificationLogPageState {
	rows = $state<NotificationDeliveryRow[]>([]);
	listLoading = $state(false);
	listLoadingMore = $state(false);
	loadMoreFailed = $state(false);
	nextOffset = $state<number | null>(null);

	detail = $state<NotificationDeliveryInspection | null>(null);
	detailStatus = $state<NotificationDetailStatus>('idle');

	private loadedKey = '';
	private listVersion = 0;
	private controller = new AbortController();
	private detailVersion = 0;
	private detailController = new AbortController();

	constructor(private readonly ports: NotificationLogPort, private readonly getUrl: () => URL, private readonly pageSize = NOTIFICATION_LOG_PAGE_SIZE) {}

	get selectedId(): string | undefined {
		return notificationLogDetailIdFromPathname(this.getUrl().pathname);
	}

	get hasMore() {
		return this.nextOffset !== null;
	}

	scopeKey() {
		return JSON.stringify([this.ports.authSession.userId, this.ports.authSession.schoolId, this.ports.authSession.grants]);
	}

	/** Query identity: account, school, grants and the server filter. The drawer path is not part of it. */
	listKey(url: URL) {
		return JSON.stringify(['notification-log', this.scopeKey(), notificationLogRequest(notificationLogFilters.read(url))]);
	}

	findRow(id: string) {
		return this.rows.find(row => row.id === id);
	}

	private async readPage(url: URL, offset: number, signal: AbortSignal) {
		const request = { ...notificationLogRequest(notificationLogFilters.read(url)), limit: this.pageSize, offset };
		return this.ports.listNotificationDeliveries(request, { signal });
	}

	async loadFirstPage(parentSignal?: AbortSignal) {
		const version = ++this.listVersion;
		this.controller.abort();
		const controller = new AbortController();
		this.controller = controller;
		const abort = () => controller.abort();
		parentSignal?.addEventListener('abort', abort, { once: true });
		if (parentSignal?.aborted)
			controller.abort();
		const url = this.getUrl();
		const key = this.listKey(url);
		this.rows = [];
		this.nextOffset = null;
		this.loadedKey = '';
		this.loadMoreFailed = false;
		this.listLoadingMore = false;
		this.listLoading = true;
		try {
			if (!this.ports.authSession.schoolId)
				return;
			const page = await this.readPage(url, 0, controller.signal);
			if (controller.signal.aborted || version !== this.listVersion || key !== this.listKey(this.getUrl()))
				return;
			this.rows = page.items;
			this.nextOffset = page.nextOffset ?? null;
			this.loadedKey = key;
		}
		finally {
			parentSignal?.removeEventListener('abort', abort);
			if (version === this.listVersion)
				this.listLoading = false;
		}
	}

	/** Appends the next batch of the same query; a failure keeps the rows and retries that batch. */
	async loadMore() {
		const offset = this.nextOffset;
		if (this.listLoading || this.listLoadingMore || offset === null)
			return;
		const url = this.getUrl();
		const key = this.listKey(url);
		if (key !== this.loadedKey)
			return;
		const version = this.listVersion;
		const signal = this.controller.signal;
		this.listLoadingMore = true;
		this.loadMoreFailed = false;
		try {
			const page = await this.readPage(url, offset, signal);
			if (signal.aborted || version !== this.listVersion || key !== this.listKey(this.getUrl()))
				return;
			const loaded = this.rows.map(row => row.id);
			this.rows = [...this.rows, ...page.items.filter(row => !loaded.includes(row.id))];
			this.nextOffset = page.nextOffset ?? null;
		}
		catch (error) {
			if (!signal.aborted && !isAbort(error))
				this.loadMoreFailed = true;
		}
		finally {
			if (version === this.listVersion)
				this.listLoadingMore = false;
		}
	}

	/** Reads one delivery's inspection independently of the loaded batches and filters. */
	async loadDetail(deliveryId: string) {
		const version = ++this.detailVersion;
		this.detailController.abort();
		const controller = new AbortController();
		this.detailController = controller;
		const scope = this.scopeKey();
		if (this.detail?.delivery.id !== deliveryId)
			this.detail = null;
		this.detailStatus = 'loading';
		const current = () => version === this.detailVersion && !controller.signal.aborted && scope === this.scopeKey();
		try {
			const inspection = await this.ports.getNotificationDeliveryInspection({ deliveryId }, { signal: controller.signal });
			if (!current())
				return;
			this.detail = inspection;
			this.detailStatus = 'ready';
		}
		catch (error) {
			if (!current() || isAbort(error))
				return;
			this.detail = null;
			this.detailStatus = [401, 403].includes(this.ports.status(error) ?? 0)
				? 'denied'
				: this.ports.status(error) === 404 ? 'not_found' : 'error';
		}
	}

	clearDetail() {
		this.detailVersion++;
		this.detailController.abort();
		this.detail = null;
		this.detailStatus = 'idle';
	}

	dispose() {
		this.listVersion++;
		this.controller.abort();
		this.clearDetail();
	}
}

export function setNotificationLogPageState(state: NotificationLogPageState) {
	setContext(NOTIFICATION_LOG_PAGE_STATE_KEY, state);
}

export function getNotificationLogPageState() {
	return getContext<NotificationLogPageState>(NOTIFICATION_LOG_PAGE_STATE_KEY);
}
