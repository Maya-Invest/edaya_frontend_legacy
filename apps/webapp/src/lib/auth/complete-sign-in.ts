import type { BootstrapSessionOptions } from '$lib/auth/bootstrap';
import type { ClassEntry } from '$lib/auth/resolve-post-auth-paths';
import { markAuthGatePassed } from '$lib/auth/auth-gate';
import { bootstrapSession } from '$lib/auth/bootstrap';
import { resetAppShellBootstrap } from '$lib/auth/bootstrap-app';
import { leaveStaffWebappForSessionKind } from '$lib/auth/leave-staff-webapp';
import { resolvePostAuthPath } from '$lib/auth/resolve-post-auth';
import { authSession } from '$lib/auth/session.svelte';
import { t } from '$lib/i18n';
import { appGoto } from '$lib/navigation/app-navigation';
import { toast } from '$lib/toast.svelte';
import { get } from 'svelte/store';

export async function completeAuthSignIn(
	successMessage?: string,
	navigation?: { replaceState: boolean },
	preferredStaffSchoolId?: string,
	verifiedAccount?: BootstrapSessionOptions['verifiedAccount'],
	entry?: { classEntry?: ClassEntry; signal: AbortSignal },
): Promise<boolean> {
	if (entry?.signal.aborted)
		return false;
	resetAppShellBootstrap();
	const { session, pendingOnboarding, staffEntry } = await bootstrapSession({ preferredStaffSchoolId, verifiedAccount, warmStaffShell: true, signal: entry?.signal });
	if (entry?.signal.aborted)
		return false;

	if (pendingOnboarding) {
		if (successMessage) {
			toast.success(successMessage);
		}
		markAuthGatePassed();
		await appGoto(resolvePostAuthPath({ session: null, pendingOnboarding: true }), navigation);
		return true;
	}

	if (!session) {
		toast.error(get(t)('auth.sessionUnavailable'));
		return false;
	}

	if (session.kind === 'teacher' || session.kind === 'guardian' || session.kind === 'student') {
		const hintKey = session.kind === 'teacher'
			? 'auth.teacherPortalGateHint'
			: session.kind === 'guardian'
				? 'auth.guardianPortalGateHint'
				: 'auth.studentPortalGateHint';
		toast.info(get(t)(hintKey));
		await leaveStaffWebappForSessionKind(session.kind, entry?.signal);
		return true;
	}

	if (successMessage) {
		toast.success(successMessage);
	}

	markAuthGatePassed();
	await appGoto(resolvePostAuthPath({
		session,
		pendingOnboarding: false,
		authUserId: authSession.authUserId,
		sessionId: staffEntry?.sessionId,
		classEntry: verifiedAccount && entry?.classEntry,
	}), navigation);
	return true;
}

export { ONBOARDING_PATH, redirectPathIfAuthenticated, resolveLinkedActorPath, resolvePostAuthPath } from '$lib/auth/resolve-post-auth';
