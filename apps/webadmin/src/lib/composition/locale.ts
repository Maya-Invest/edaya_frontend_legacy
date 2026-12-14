import { createLocale } from '../locale.svelte';

const localeKey = 'edaya-admin-locale';

export const { ui, restoreLocale, selectLocale, t, timestamp, dispose: disposeLocale } = createLocale({
	read: () => localStorage.getItem(localeKey),
	write: value => localStorage.setItem(localeKey, value),
	language: (value) => { document.documentElement.lang = value; },
});
