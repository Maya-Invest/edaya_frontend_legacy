import type { LayoutLoad } from './$types';
import { browser } from '$app/environment';
import { bootstrapSession } from '$lib/auth/bootstrap';
import { prepareLanguage } from '$lib/i18n';

export const ssr = false;
export const prerender = true;

let initial = true;
export const load: LayoutLoad = async ({ url, route }) => {
	// Begin the first staff session while the locale chunk loads. Never bootstrap on link prefetch.
	if (browser && initial && url.href === location.href) {
		initial = false;
		if (route.id?.startsWith('/(app)/'))
			void bootstrapSession({ warmStaffShell: true }).catch(() => {});
	}
	await prepareLanguage(url.pathname);
};
