import type { ClassEntry } from '$lib/auth/resolve-post-auth-paths';
import type { AfterNavigate } from '@sveltejs/kit';
import { hasAuthGatePassed } from '$lib/auth/auth-gate';
import { bootstrapSession } from '$lib/auth/bootstrap';
import { authSession } from '$lib/auth/session.svelte';

export function shouldEnforceLoginGate(): boolean {
	if (!authSession.ready || hasAuthGatePassed()) {
		return false;
	}

	return authSession.hasAuthAccount || authSession.isLoggedIn || authSession.needsOnboarding;
}

/** Only the gate's current navigation carries a class link. Never persist the URL. */
export async function gatedClassEntry({ type, from, to }: AfterNavigate): Promise<ClassEntry | undefined> {
	if (type !== 'goto' || !from?.route.id?.startsWith('/(app)/classes/[classId]/')
		|| !to || to.url.pathname !== '/login' || to.url.search || to.url.hash
		|| !shouldEnforceLoginGate() || !authSession.isLoggedIn || authSession.sessionKind !== 'staff') {
		return;
	}

	// The app layout reached the gate with a completed, cached bootstrap.
	const { staffEntry } = await bootstrapSession();
	if (staffEntry?.sessionId)
		return { ...staffEntry, from: from.url, origin: to.url.origin };
}
