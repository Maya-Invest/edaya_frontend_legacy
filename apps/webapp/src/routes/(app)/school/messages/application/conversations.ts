import type { components } from '$lib/api/schema';

type Schema = components['schemas'];
export type Conversation = Schema['ConversationsResponse']['items'][number];
export type ConversationDetail = Schema['ConversationDetailResponse'];
export type ConversationFilters = Omit<Schema['ConversationsQuery'], 'offset' | 'limit'>;
type Action = 'reply' | 'resolve';
interface Attempt { digest: string; id: string }

export interface ConversationPort {
	identity: () => string;
	list: (query: Schema['ConversationsQuery']) => Promise<Schema['ConversationsResponse']>;
	get: (query: Schema['ConversationDetailQuery']) => Promise<ConversationDetail>;
	mark: (command: Schema['MarkConversationReadCommand']) => Promise<unknown>;
	reply: (command: Schema['ReplyConversationCommand']) => Promise<unknown>;
	resolve: (command: Schema['ResolveConversationCommand']) => Promise<unknown>;
	requestId: () => string;
	failure: (error: unknown) => 'unavailable' | 'changed' | 'other';
	message: (key: 'messages.failed' | 'messages.changed' | 'messages.sent' | 'messages.resolved') => string;
	commit: (request: () => Promise<unknown>, options: {
		current: () => boolean;
		successMessage: string;
		onSuccess: () => Promise<void>;
	}) => Promise<unknown | null>;
}

export function conversations(port: ConversationPort) {
	return {
		identity: () => port.identity(),
		message: (key: Parameters<ConversationPort['message']>[0]) => port.message(key),
		failure: (error: unknown) => port.failure(error),
		list: (query: Schema['ConversationsQuery']) => port.list(query),
		get: (query: Schema['ConversationDetailQuery']) => port.get(query),
		mark: (input: Schema['MarkConversationReadCommand']) => port.mark(input),
		async visible(input: ConversationFilters, count: number, current: () => boolean) {
			const items = new Map<string, Conversation>();
			let offset = 0;
			let total = 0;
			let unreadCount = 0;
			let exhausted = false;
			do {
				const page = await port.list({ ...input, offset, limit: Math.min(100, count - offset) });
				if (!current())
					throw new Error('Conversation list changed during refresh');
				for (const item of page.items)
					items.set(item.id, item);
				offset += page.items.length;
				total = page.total;
				unreadCount = page.unreadCount;
				exhausted = !page.items.length || offset >= total;
			} while (!exhausted && offset < count);
			return { items: [...items.values()], offset, total, unreadCount, exhausted };
		},
		prepare(kind: Action, conversationId: string, expectedVersion: number, draft: string, previous: Attempt | null) {
			const body = draft.trim();
			const digest = JSON.stringify([kind, conversationId, expectedVersion, kind === 'reply' ? body : null]);
			const attempt = previous?.digest === digest ? previous : { digest, id: port.requestId() };
			const command = { conversationId, expectedVersion, requestId: attempt.id };
			return {
				attempt,
				send(current: () => boolean, onSuccess: () => Promise<void>, review: () => Promise<void>) {
					return port.commit(async () => {
						try {
							return kind === 'reply' ? await port.reply({ ...command, body }) : await port.resolve(command);
						}
						catch (error) {
							if (port.failure(error) === 'changed' && current()) {
								await review();
								throw new Error(port.message('messages.changed'));
							}
							throw error;
						}
					}, { current, onSuccess, successMessage: port.message(kind === 'reply' ? 'messages.sent' : 'messages.resolved') });
				},
			};
		},
	};
}

export type Conversations = ReturnType<typeof conversations>;
