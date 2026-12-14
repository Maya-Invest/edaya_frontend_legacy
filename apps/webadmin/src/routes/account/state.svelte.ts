import type { Administration } from '$lib/composition/context';
import { fromStore } from 'svelte/store';

export function createAccountState(dependencies: Pick<Administration, 'adminSession' | 'authClient'>) {
	const { adminSession, authClient } = dependencies;
	const admission = fromStore(adminSession);
	let security = $state<{
		totpEnabled: boolean;
		totpRequired: boolean;
	} | null>(null);
	let error = $state('');
	let revision = $state(0);
	$effect(() => {
		void revision;
		security = null;
		error = '';
		let alive = true;
		void authClient.security().then((result) => {
			if (!alive) {
				return;
			}
			security = result.data;
			error = result.error?.message ?? '';
		});
		return () => {
			alive = false;
		};
	});
	return {
		retry: () => revision++,
		get admission() {
			return admission.current;
		},
		get security() {
			return security;
		},
		get error() {
			return error;
		},
	};
}
