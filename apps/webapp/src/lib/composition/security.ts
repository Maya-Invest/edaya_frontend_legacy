import type { SecurityPort } from '$lib/application/security';
import { authClient } from '$lib/auth/client';
import { authSession } from '$lib/auth/session.svelte';
import { t } from '$lib/i18n';
import { get } from 'svelte/store';

export function composeSecurity(): SecurityPort {
	return {
		account: authClient,
		session: authSession,
		translate: key => get(t)(key),
		navigate: href => window.location.assign(href),
	};
}
