import type { NotificationLanguagePort } from '$lib/application/notification-language';
import { authClient } from '$lib/auth/client';
import { authSession } from '$lib/auth/session.svelte';

export function composeNotificationLanguage(): NotificationLanguagePort {
	return {
		account: authClient,
		session: authSession,
	};
}
