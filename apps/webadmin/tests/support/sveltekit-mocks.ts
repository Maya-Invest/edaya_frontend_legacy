import { installRunes } from '@edaya/web-testing/runes';
import { afterEach, mock } from 'bun:test';
import { SvelteURL } from 'svelte/reactivity';
import { disposeStores } from './store';

installRunes();

export const route = new SvelteURL('http://localhost/');
afterEach(() => {
	disposeStores();
	route.href = 'http://localhost/';
});

mock.module('$app/state', () => ({ page: { url: route } }));
mock.module('$app/paths', () => ({ resolve: (value: string) => value }));
mock.module('$app/navigation', () => ({
	beforeNavigate: () => {},
	goto: async (target: string) => {
		route.href = new URL(target, route).href;
	},
}));
