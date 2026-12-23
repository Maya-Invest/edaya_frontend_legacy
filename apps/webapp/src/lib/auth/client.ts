import { academicContext } from '$lib/academic/context.svelte';
import { apiBaseUrl } from '$lib/env/api-target';
import { identity } from '../composition/identity';
import { clearAuthGate, hasAuthGatePassed } from './auth-gate';
import { accessTokens } from './bearer-fetch';

export type { AccountIdentifier, AccountUser, AuthFailure, AuthOutcome, AuthSnapshot, AuthTerms, NotificationLanguage, OtpStart, PrimaryStatus } from '@edaya/web-auth';
export const { authRequest } = identity;
export const authClient = {
	...identity.authClient,
	async getSession(current: () => boolean = () => true) {
		const generation = identity.tokens.generation;
		const account = await identity.authClient.getSession();
		if (account.error?.status === 401 && generation === identity.tokens.generation && current()) {
			identity.tokens.clear();
			clearAuthGate();
			academicContext.reset();
		}
		return account;
	},
};

let firstVisit = true;

/** Only overlap independent cookie checks on a returning visit. The API verifies all access tokens. */
export async function restoreAccount(current: () => boolean) {
	const warm = firstVisit && hasAuthGatePassed();
	firstVisit = false;
	const generation = accessTokens.generation;
	const session = authClient.getSession(current);
	if (!warm)
		return session;
	const [account, token] = await Promise.all([session, accessTokens.get(apiBaseUrl).catch(() => null)]);
	if (token && generation === accessTokens.generation && current()) {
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
