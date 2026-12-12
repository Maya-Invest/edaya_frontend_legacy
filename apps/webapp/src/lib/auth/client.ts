import { apiBaseUrl } from '$lib/env/api-target';
import { createAccountClient } from '@edaya/web-auth';
import { hasAuthGatePassed } from './auth-gate';
import { accessTokens } from './bearer-fetch';
import { authTransport } from './transport';

export type { AccountIdentifier, AccountUser, AuthFailure, AuthOutcome, AuthSnapshot, AuthTerms, NotificationLanguage, OtpStart, PrimaryStatus } from '@edaya/web-auth';
export const { authClient, authRequest } = createAccountClient(authTransport, () => accessTokens.clear());

let firstVisit = true;

/** Only overlap independent cookie checks on a returning visit. The API verifies all access tokens. */
export async function restoreAccount() {
	const warm = firstVisit && hasAuthGatePassed();
	firstVisit = false;
	const session = authClient.getSession();
	if (!warm)
		return session;
	const [account, token] = await Promise.all([session, accessTokens.get(apiBaseUrl).catch(() => null)]);
	if (token) {
		// Discard mismatched credentials if another tab changed the session during restoration.
		try {
			const payload = token.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/');
			const claims = JSON.parse(atob(payload)) as { sub?: string; sid?: string };
			if (!account.data || claims.sub !== account.data.user.id || claims.sid !== account.data.session.id)
				accessTokens.invalidate(apiBaseUrl, token);
		}
		catch {
			accessTokens.invalidate(apiBaseUrl, token);
		}
	}
	return account;
}
