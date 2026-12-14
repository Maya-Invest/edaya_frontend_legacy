import { SvelteMap } from 'svelte/reactivity';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastItem {
	id: number;
	kind: ToastKind;
	message: string;
}

type Schedule = (callback: () => void, delay: number) => () => void;

export class ToastStore {
	private readonly cancellations = new SvelteMap<number, () => void>();
	constructor(private readonly schedule?: Schedule) {}

	items = $state<ToastItem[]>([]);
	private nextId = 0;

	push(message: string, kind: ToastKind = 'info', durationMs = 3200) {
		const id = ++this.nextId;
		this.items = [...this.items, { id, kind, message }];
		if (this.schedule)
			this.cancellations.set(id, this.schedule(() => this.dismiss(id), durationMs));
	}

	success(message: string) {
		this.push(message, 'success');
	}

	error(message: string) {
		this.push(message, 'error', 8000);
	}

	info(message: string) {
		this.push(message, 'info');
	}

	dismiss(id: number) {
		this.cancellations.get(id)?.();
		this.cancellations.delete(id);
		this.items = this.items.filter(t => t.id !== id);
	}

	dispose() {
		for (const cancel of this.cancellations.values())
			cancel();
		this.cancellations.clear();
		this.items = [];
	}
}
