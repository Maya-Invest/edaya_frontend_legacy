import { ToastStore } from './toast-store.svelte';

export type { ToastItem, ToastKind } from './toast-store.svelte';

function schedule(callback: () => void, delay: number) {
	const handle = window.setTimeout(callback, delay);
	return () => window.clearTimeout(handle);
}

export const toast = new ToastStore(typeof window === 'undefined' ? undefined : schedule);
