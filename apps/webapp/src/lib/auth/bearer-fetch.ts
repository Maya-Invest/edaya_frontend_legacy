import { apiBaseUrl } from '$lib/env/api-target';
import { identity } from '../composition/identity';
import { canonicalHttpOrigin } from './access-token';

export const accessTokens = identity.tokens;
const send = identity.authorized(canonicalHttpOrigin(apiBaseUrl));

/** School API fetch pinned to the selected API origin. */
export function bearerFetch(url: string, init?: RequestInit): Promise<Response> {
	return send(url, init);
}

/** Origin-pinned fetch for any first-party API that shares this identity session. */
export function createApiBearerFetch(origin: string) {
	return identity.authorized(canonicalHttpOrigin(origin));
}
