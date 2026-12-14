import type {
	Conversations,
	Conversation as Summary,
	ConversationDetail as Detail,
	ConversationFilters as ListInput,
} from './application/conversations';
import { resolvePageLoad } from '$lib/queries/page-status';
import { SvelteMap } from 'svelte/reactivity';
import { messageQueryKey } from './message-query-key';

const PAGE_SIZE = 25;
export class MessagesPageState {
	readonly queryKey = messageQueryKey;
	items = $state<Summary[]>([]);
	detail = $state<Detail | null>(null);
	total = $state(0);
	unreadCount = $state(0);
	private offset = 0;
	private listKey = $state('');
	get hasLoadedList() {
		return this.listKey === this.currentListKey;
	}

	loadingMore = $state(false);
	loadMoreError = $state(false);
	private exhausted = $state(false);
	busy = $state(false);
	error = $state('');
	draft = $state('');
	sending = $state(false);
	needsReview = $state(false);
	private replyVersion: number | null = null;
	beginReply() {
		this.replyVersion = this.detail?.conversation.version ?? null;
		this.needsReview = false;
	}

	private generation = 0;
	private retry: {
		digest: string;
		id: string;
	} | null = null;

	private loadedIdentity = '';
	private loadingOlder = false;
	private lifetime = 0;
	constructor(
		private readonly url: () => URL,
		private readonly service: Conversations,
	) {}

	get identity() {
		return this.service.identity();
	}

	get selectedId() {
		return this.url().pathname.split('/').filter(Boolean)[2];
	}

	get destination(): 'all' | 'school' | 'teacher' {
		const params = this.url().searchParams;
		const type = params.get('type') ?? params.get('view');
		return type === 'school' || type === 'teacher' ? type : 'all';
	}

	private listInput(): ListInput {
		const url = this.url();
		const status = url.searchParams.get('status');
		return {
			...(this.destination !== 'all' ? { destination: this.destination } : {}),
			...(status === 'awaiting_school' || status === 'awaiting_guardian' || status === 'resolved' ? { status } : {}),
			...(url.searchParams.get('search')?.trim() ? { search: url.searchParams.get('search')!.trim().slice(0, 200) } : {}),
			order: url.searchParams.get('order') === 'oldest_awaiting' ? 'oldest_awaiting' : 'latest',
		};
	}

	private get currentListKey() {
		return JSON.stringify([this.identity, this.listInput()]);
	}

	get hasMore() {
		return this.items.length < this.total && !this.exhausted && !this.loadMoreError;
	}

	async loadMore() {
		if (this.busy || this.loadingMore || !this.hasMore || this.listKey !== this.currentListKey)
			return;
		const generation = this.generation;
		const key = this.currentListKey;
		this.loadingMore = true;
		try {
			const page = await this.service.list({ ...this.listInput(), offset: this.offset, limit: PAGE_SIZE });
			if (generation !== this.generation || key !== this.currentListKey)
				return;
			this.items = [...new SvelteMap([...this.items, ...page.items].map(item => [item.id, item])).values()];
			this.offset += page.items.length;
			this.total = page.total;
			this.unreadCount = page.unreadCount;
			this.exhausted = page.items.length === 0 || this.offset >= page.total;
		}
		catch {
			if (generation === this.generation && key === this.currentListKey)
				this.loadMoreError = true;
		}
		finally {
			if (generation === this.generation)
				this.loadingMore = false;
		}
	}

	async retryLoadMore() {
		this.loadMoreError = false;
		await this.loadMore();
	}

	clear() {
		this.lifetime++;
		this.generation++;
		this.busy = false;
		this.loadingOlder = false;
		this.items = [];
		this.detail = null;
		this.draft = '';
		this.retry = null;
		this.replyVersion = null;
		this.needsReview = false;
		this.error = '';
		this.total = 0;
		this.offset = 0;
		this.listKey = '';
		this.exhausted = false;
		this.loadingMore = false;
		this.loadMoreError = false;
		this.unreadCount = 0;
		this.sending = false;
	}

	query = (url: URL) =>
		resolvePageLoad(url, {
			empty: () => ({}),
			load: async () => {
				await this.load();
				return {};
			},
			hasItems: () => true,
			errorMessage: this.service.message('messages.failed'),
		});

	async load() {
		if (this.loadedIdentity !== this.identity) {
			this.clear();
			this.loadedIdentity = this.identity;
		}
		const identity = this.identity;
		const generation = ++this.generation;
		const url = this.url();
		const selected = this.selectedId;
		const key = this.currentListKey;
		if (key !== this.listKey) {
			this.items = [];
			this.total = 0;
			this.offset = 0;
			this.exhausted = false;
			this.loadMoreError = false;
		}
		const isCurrent = () =>
			identity === this.identity && generation === this.generation && key === this.currentListKey && selected === this.selectedId;
		this.loadingMore = false;
		this.busy = true;
		try {
			const [page, detail] = await Promise.all([
				this.service.visible(this.listInput(), Math.max(PAGE_SIZE, this.offset), isCurrent),
				selected ? this.service.get({ conversationId: selected, limit: 50 }) : Promise.resolve(null),
			]);
			if (!isCurrent())
				return;
			if (this.detail?.conversation.id !== detail?.conversation.id) {
				this.draft = '';
				this.retry = null;
				this.replyVersion = null;
				this.needsReview = false;
			}
			const previous = this.detail;
			const older
				= previous && detail && previous.conversation.id === detail.conversation.id && detail.messages.length
					? previous.messages.filter(message => message.sequence < detail.messages[0].sequence)
					: [];
			this.items = page.items;
			this.listKey = key;
			this.offset = page.offset;
			this.exhausted = page.exhausted;
			this.total = page.total;
			this.unreadCount = page.unreadCount;
			this.detail
				= detail && older.length ? { ...detail, messages: [...older, ...detail.messages], hasMore: previous?.hasMore ?? detail.hasMore } : detail;
			if (url.searchParams.get('modal') === 'reply' && this.replyVersion === null)
				this.replyVersion = detail?.conversation.version ?? null;
			this.error = '';
			if (detail?.messages.length) {
				const through = detail.messages[detail.messages.length - 1].sequence;
				if (detail.conversation.unread)
					await this.service.mark({ conversationId: detail.conversation.id, throughSequence: through });
				if (!isCurrent())
					return;
				const listed = page.items.find(row => row.id === detail.conversation.id);
				if (listed?.unread && listed.lastSequence <= through) {
					this.items = this.items.map(row => (row.id === listed.id ? { ...row, unread: false } : row));
					this.unreadCount = Math.max(0, page.unreadCount - 1);
				}
				else if (!listed && detail.conversation.unread && !page.exhausted && page.unreadCount > 0) {
					// A direct link can point beyond this window or outside the filter.
					const counts = await this.service.list({ ...this.listInput(), offset: 0, limit: 1 });
					if (isCurrent())
						this.unreadCount = counts.unreadCount;
				}
			}
		}
		catch (e) {
			if (isCurrent()) {
				this.error = this.service.message('messages.failed');
				if (this.service.failure(e) === 'unavailable')
					this.clear();
			}
			throw e;
		}
		finally {
			if (generation === this.generation)
				this.busy = false;
		}
	}

	async refresh() {
		if (this.busy || this.loadingMore)
			return;
		try {
			await this.load();
		}
		catch {
			/* The visible error owns retry feedback. */
		}
	}

	async older() {
		const current = this.detail;
		if (!current?.hasMore || !current.messages.length || this.loadingOlder)
			return;
		const identity = this.identity;
		const generation = this.generation;
		this.loadingOlder = true;
		try {
			const page = await this.service.get({ conversationId: current.conversation.id, beforeSequence: current.messages[0].sequence, limit: 50 });
			if (identity === this.identity && generation === this.generation && this.detail?.conversation.id === current.conversation.id) {
				const messages = [...page.messages, ...this.detail.messages];
				this.detail = {
					...this.detail,
					messages: messages.filter((message, index) => messages.findIndex(other => other.sequence === message.sequence) === index),
					hasMore: page.hasMore,
				};
			}
		}
		catch {
			if (identity === this.identity && generation === this.generation)
				this.error = this.service.message('messages.failed');
		}
		finally {
			if (identity === this.identity)
				this.loadingOlder = false;
		}
	}

	async mutate(kind: 'reply' | 'resolve'): Promise<boolean> {
		const current = this.detail?.conversation;
		if (
			!current
			|| !current.allowedActions[kind === 'reply' ? 'reply' : 'resolve']
			|| this.sending
			|| (kind === 'reply' && (!this.draft.trim() || this.needsReview))
		) {
			return false;
}
		const identity = this.identity;
		const lifetime = this.lifetime;
		const active = () => lifetime === this.lifetime && identity === this.identity && this.selectedId === current.id;
		const version = kind === 'reply' ? (this.replyVersion ?? current.version) : current.version;
		const action = this.service.prepare(kind, current.id, version, this.draft, this.retry);
		this.retry = action.attempt;
		this.sending = true;
		try {
			const result = await action.send(
				active,
				async () => {
					if (!active())
						return;
					this.draft = '';
					this.retry = null;
					await this.load();
				},
				async () => {
					await this.refresh();
					if (active()) {
						this.needsReview = true;
						this.error = this.service.message('messages.changed');
					}
				},
			);
			return active() && result !== null;
		}
		finally {
			if (lifetime === this.lifetime)
				this.sending = false;
		}
	}
}
