import { browserSchedule } from './composition/schedule';
import { ToastStore } from './toast-store.svelte';

export type { ToastItem, ToastKind } from './toast-store.svelte';

export const toast = new ToastStore(browserSchedule);
