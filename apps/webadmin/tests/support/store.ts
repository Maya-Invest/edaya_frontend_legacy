import type { AdministrationNavigation } from '../../src/lib/application/navigation';
import { SvelteURL } from 'svelte/reactivity';
import type { PlatformMe, PlatformPermission } from '../../src/lib/auth/platform-session';
import { testClock } from '@edaya/web-testing';
import { flushSync, tick } from 'svelte';
import * as client from 'svelte/internal/client';
import { createPlatformSession } from '../../src/lib/auth/platform-session';

const cleanups = new Set<() => void>();
export function disposeStores() {
	for (const dispose of Array.from(cleanups).reverse())
		dispose();
	cleanups.clear();
}

// Supply the component context normally emitted by the client compiler so
// onDestroy and subscriptions share a real Svelte lifecycle without a DOM.
export function mountStore<T>(create: () => T) {
	let state!: T;
	const dispose = client.effect_root(() => {
		client.push({}, true);
		try {
			state = create();
		}
		finally {
			client.pop();
		}
	});
	cleanups.add(dispose);
	flushSync();
	return { state, dispose() {
		if (cleanups.delete(dispose))
			dispose();
	} };
}

export async function operator(...permissions: PlatformPermission[]) {
	const me: PlatformMe = {
		kind: 'platform',
		actorId: 'actor',
		subjectId: 'subject',
		email: 'operator@example.test',
		assuranceLevel: 'verified',
		permissions,
	};
	const adminSession = createPlatformSession({
		session: async () => ({}),
		me: async () => me,
		clear: () => {},
		signOut: async () => {},
	});
	cleanups.add(adminSession.dispose);
	await adminSession.restore();
	const route = new SvelteURL('http://localhost/');
	let guard: Parameters<AdministrationNavigation['before']>[0] | undefined;
	const navigation: AdministrationNavigation = {
		url: route,
		before(callback) { guard = callback; },
		async go(href) {
			let cancelled = false;
			guard?.({ willUnload: false, cancel: () => { cancelled = true; } });
			if (!cancelled) route.href = new URL(href, route).href;
		},
	};
	return { navigation, adminSession, id: testClock().id, now: () => 1000, every: () => () => {}, schedule };
}

export function schedule(callback: () => void, delay: number) {
	const timer = setTimeout(callback, delay);
	return () => clearTimeout(timer);
}

export async function settle() {
	flushSync();
	await tick();
	await tick();
	flushSync();
}
