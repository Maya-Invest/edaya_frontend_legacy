import type { MessageCounter } from '$lib/application/message-count';
import { getContext, setContext } from 'svelte';

const contextKey = Symbol('message-count');

/** Unresolved totals across all authorized conversations, independent of the visible inbox filters. */
export class MessageCountState {
	private value = $state<number | null>(null);
	private loadedScope = $state('');
	private generation = 0;
	private pending = false;

	constructor(private readonly service: MessageCounter) {}
	get scope() {
		return this.service.scope();
	}

	get count() {
		return this.scope && this.loadedScope === this.scope ? this.value : null;
	}

	async refresh(signal?: AbortSignal) {
		const scope = this.scope;
		if (!scope || this.pending)
			return;
		const generation = this.generation;
		this.pending = true;
		try {
			const count = await this.service.unresolved(signal);
			if (generation === this.generation && scope === this.scope) {
				this.value = count;
				this.loadedScope = scope;
			}
		}
		catch {
			if (generation === this.generation && scope === this.scope)
				this.value = null;
		}
		finally {
			if (generation === this.generation)
				this.pending = false;
		}
	}

	start() {
		const controller = new AbortController();
		let cancel: (() => void) | undefined;
		let interval = 15_000;
		const poll = async () => {
			if (this.service.hidden() || controller.signal.aborted)
				return;
			const previous = this.count;
			await this.refresh(controller.signal);
			if (controller.signal.aborted || this.service.hidden())
				return;
			interval = previous !== null && this.count === previous ? Math.min(interval * 2, 60_000) : 15_000;
			cancel = this.service.schedule(poll, interval);
		};
		const onVisibility = () => {
			cancel?.();
			interval = 15_000;
			if (!this.service.hidden() && !this.pending)
				void poll();
		};
		void poll();
		const unsubscribe = this.service.onVisibility(onVisibility);
		return () => {
			controller.abort();
			cancel?.();
			unsubscribe();
			this.generation++;
			this.pending = false;
		};
	}
}

export function provideMessageCount(state: MessageCountState) {
	setContext(contextKey, state);
}

export function getMessageCount() {
	return getContext<MessageCountState | undefined>(contextKey);
}
