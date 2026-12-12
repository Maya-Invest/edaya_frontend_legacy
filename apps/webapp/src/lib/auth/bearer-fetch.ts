import { apiBaseUrl } from '$lib/env/api-target';
import { createAuthClient } from '@maya-invest/edaya-api-client';
import { canonicalHttpOrigin, createAccessTokenManager, createBearerFetch } from './access-token';
import { authTransport } from './transport';

const schoolApiOrigin = canonicalHttpOrigin(apiBaseUrl);

const account = createAuthClient(authTransport);
export const accessTokens = createAccessTokenManager(resource => account.accessToken({ resource }));

const send = createBearerFetch(accessTokens, schoolApiOrigin);

/** School API fetch pinned to the selected API origin. */
export function bearerFetch(url: string, init?: RequestInit): Promise<Response> {
	return send(url, init);
}

/** Origin-pinned fetch for any first-party API that shares this identity session. */
export function createApiBearerFetch(origin: string) {
	return createBearerFetch(accessTokens, canonicalHttpOrigin(origin));
}
