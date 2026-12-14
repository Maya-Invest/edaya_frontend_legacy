import type { components } from '@maya-invest/edaya-api-client/schema';
import { createIdentityAPI, createSchoolClient } from '@edaya/web-api';
import { platformPorts } from '../adapters/platform';
import { createPlatformTransport } from '../api/platform-transport';
import { createInvitations } from '../application/invitations';
import { createPlatformSession } from '../auth/platform-session';
import { restoreLocale } from '../ui.svelte';
import { navigation } from './navigation';

export function createAdministration(origin: string) {
	const identity = createIdentityAPI(origin);
	let denied: (status: number) => void = () => {};
	const transport = createPlatformTransport(
		(path, init) => identity.authorized(origin || window.location.origin)(path, init),
		status => denied(status),
	);
	const client = createSchoolClient<components['schemas']>(transport);
	const ports = platformPorts(client);
	const adminSession = createPlatformSession({
		session: identity.session,
		me: client.platformUsers.me,
		clear: identity.tokens.clear,
		signOut: identity.signOut,
	});
	denied = adminSession.invalidate;
	return {
		...ports,
		navigation,
		invitations: createInvitations(ports.invitations),
		adminSession,
		restoreLocale,
		authClient: identity.authClient,
		authRequest: identity.authRequest,
		id: () => crypto.randomUUID(),
		// eslint-disable-next-line no-alert
		confirmDiscard: (message: string) => window.confirm(message),
		now: () => Date.now(),
		every(callback: () => void, delay: number) {
			const timer = setInterval(callback, delay);
			return () => clearInterval(timer);
		},
		schedule(callback: () => void, delay: number) {
			const timer = setTimeout(callback, delay);
			return () => clearTimeout(timer);
		},
	};
}
