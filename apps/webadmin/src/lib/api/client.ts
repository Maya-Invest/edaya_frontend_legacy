import type { components } from '@maya-invest/edaya-api-client/schema';
import {
	createAccessTokenManager,
	createAccountClient,
	createAccountTransport,
	createBearerFetch,
} from '@edaya/web-auth';
import {
	createAuthClient,
	createSchoolClient,
} from '@maya-invest/edaya-api-client';
import { createPlatformSession } from '../auth/platform-session';
import { apiBaseUrl } from './api-target';
import { createPlatformTransport } from './platform-transport';

const accountTransport = createAccountTransport(apiBaseUrl);
const account = createAuthClient(accountTransport);
const tokens = createAccessTokenManager(resource =>
	account.accessToken({ resource }),
);
export const { authClient, authRequest } = createAccountClient(
	accountTransport,
	tokens.clear,
);
let onDenied: (status: number) => void = () => {};
const transport = createPlatformTransport(
	(path, init) => {
		const origin = apiBaseUrl || window.location.origin;
		return createBearerFetch(tokens, origin)(path, init);
	},
	status => onDenied(status),
);
export const platform = createSchoolClient<components['schemas']>(transport);
export const adminSession = createPlatformSession({
	session: () => account.getSession({}),
	me: () => platform.platformUsers.me(),
	clear: tokens.clear,
	signOut: () => account.signOut({}),
});

onDenied = status => adminSession.invalidate(status);

export function errorMessage(error: unknown): string {
	if (typeof error === 'object' && error !== null && 'body' in error) {
		const body = error.body;
		if (
			typeof body === 'object'
			&& body !== null
			&& 'code' in body
			&& typeof body.code === 'string'
		) {
			return body.code;
		}
	}
	return 'Request failed / Échec de la demande';
}
