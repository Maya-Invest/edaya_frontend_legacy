import type { components } from '@maya-invest/edaya-api-client/schema';
import { writable } from 'svelte/store';

export type PlatformMe = components['schemas']['PlatformMeResponse'];
export type PlatformPermission = PlatformMe['permissions'][number];
export type Admission
	= | { status: 'loading' | 'anonymous' | 'restricted' | 'error'; me: null }
		| { status: 'ready'; me: PlatformMe };

export function createPlatformSession(deps: {
	session: () => Promise<unknown>;
	me: () => Promise<PlatformMe>;
	clear: () => void;
	signOut: () => Promise<unknown>;
}) {
	const state = writable<Admission>({ status: 'loading', me: null });
	let generation = 0;
	let disposed = false;
	let pending: Promise<void> | undefined;
	function reset(status: 'anonymous' | 'restricted') {
		generation++;
		pending = undefined;
		deps.clear();
		state.set({ status, me: null });
	}
	function restore() {
		if (disposed)
			return Promise.resolve();
		if (pending)
			return pending;
		const started = ++generation;
		deps.clear();
		state.set({ status: 'loading', me: null });
		pending = (async () => {
			let accountVerified = false;
			try {
				await deps.session();
				accountVerified = true;
				if (started !== generation)
					return;
				const me = await deps.me();
				if (started === generation)
					state.set({ status: 'ready', me });
			}
			catch (error) {
				if (started !== generation)
					return;
				const status
					= typeof error === 'object' && error !== null && 'status' in error
						? error.status
						: undefined;
				deps.clear();
				state.set({
					status:
						status === 401 && !accountVerified
							? 'anonymous'
							: status === 401 || status === 403
								? 'restricted'
								: 'error',
					me: null,
				});
			}
			finally {
				if (started === generation)
					pending = undefined;
			}
		})();
		return pending;
	}
	return {
		subscribe: state.subscribe,
		dispose() {
			disposed = true;
			reset('anonymous');
		},
		restore,
		async signOut() {
			reset('anonymous');
			await deps.signOut();
		},
		invalidate(status: number) {
			if ((status === 401 || status === 403) && !pending)
				void restore();
		},
	};
}

export function can(me: PlatformMe | null, permission: PlatformPermission) {
	return me?.permissions.includes(permission) ?? false;
}

/** Redirects remain in the admin application, never in an external origin. */
export function safeReturnPath(value: string | null): string {
	if (
		!value
		|| !value.startsWith('/')
		|| value.startsWith('//')
		|| value.includes('\\')
		|| [...value].some(char => char.charCodeAt(0) < 32)
	) {
		return '/';
	}
	const parsed = new URL(value, 'https://admin.invalid');
	if (
		parsed.origin !== 'https://admin.invalid'
		|| parsed.pathname.startsWith('//')
		|| parsed.pathname === '/login'
	) {
		return '/';
	}
	return parsed.pathname + parsed.search + parsed.hash;
}
