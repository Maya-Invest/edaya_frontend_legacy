import { MediaQuery } from 'svelte/reactivity';
import { createThemeStore } from '../theme-store.svelte';

function remember(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	}
	catch { /* Keep the in-memory preference when storage is unavailable. */ }
}

export function createTheme() {
	const device = new MediaQuery('(prefers-color-scheme: dark)');
	const root = document.documentElement;
	return createThemeStore({
		mode: root.dataset.mode,
		palette: root.dataset.palette,
		dark: () => device.current,
		remember,
		apply(choice, palette, mode) {
			root.dataset.mode = choice;
			root.dataset.palette = palette;
			root.dataset.theme = palette === 'edaya' ? `edaya-${mode}` : mode;
		},
	});
}
