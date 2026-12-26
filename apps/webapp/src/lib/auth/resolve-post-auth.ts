import type { ClassEntry } from '$lib/auth/resolve-post-auth-paths';
import type { SessionSnapshot } from '$lib/auth/types';
import {
	ONBOARDING_PATH,
	resolveLinkedActorPath as resolveLinkedActorPathCore,
	resolvePostAuthPath as resolvePostAuthPathCore,
} from '$lib/auth/resolve-post-auth-paths';
import { authSession } from '$lib/auth/session.svelte';
import { onboardingResumePath } from '$lib/onboarding/resume-onboarding';

export { ONBOARDING_PATH };

export function resolveLinkedActorPath(session?: SessionSnapshot | null): string {
	return resolveLinkedActorPathCore(session, {
		sessionKind: authSession.sessionKind,
	});
}

export function resolvePostAuthPath(options: {
	classEntry?: ClassEntry;
	sessionId?: string;
	session: SessionSnapshot | null;
	pendingOnboarding: boolean;
	authUserId?: string | null;
}): string {
	return resolvePostAuthPathCore({
		...options,
		authUserId: options.authUserId ?? authSession.authUserId,
		sessionKind: authSession.sessionKind,
		serverOnboardingStatus: authSession.serverOnboardingStatus,
		onboardingStatusUnknown: authSession.onboardingStatusUnknown,
	});
}

export function redirectPathIfAuthenticated(): string | null {
	if (!authSession.ready) {
		return null;
	}

	if (authSession.needsOnboarding) {
		return resolvePostAuthPath({ session: null, pendingOnboarding: true });
	}

	if (authSession.onboardingStatusUnknown) {
		return null;
	}

	if (authSession.isLoggedIn) {
		if (authSession.sessionKind === 'staff') {
			const resumePath = onboardingResumePath(
				authSession.authUserId,
				authSession.schoolId,
				authSession.serverOnboardingStatus,
			);
			if (resumePath) {
				return resumePath;
			}
		}
		return resolveLinkedActorPath();
	}

	return null;
}
