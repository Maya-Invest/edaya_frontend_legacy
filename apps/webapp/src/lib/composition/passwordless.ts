import type { PasswordlessPort } from '$lib/application/passwordless';
import { authClient } from '$lib/auth/client';
import { completeAuthSignIn } from '$lib/auth/complete-sign-in';
import { t } from '$lib/i18n';
import { get } from 'svelte/store';

export function composePasswordless(): PasswordlessPort {
	return {
		account: authClient,
		translate: key => get(t)(key),
		now: () => Date.now(),
		newId: () => crypto.randomUUID(),
	};
}

export function completePasswordlessSignIn() {
	return completeAuthSignIn('');
}
