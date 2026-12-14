import { browser } from '$app/environment';
import { readPreference, writePreference } from '$lib/preferences/storage';
import { ShellContext } from './sidebar.svelte';

const key = 'edaya:sidebarOpen';

export const shellContext = new ShellContext({
	read: () => browser ? readPreference('local', key) : null,
	write: (value) => {
		if (browser)
			writePreference('local', key, value);
	},
});
