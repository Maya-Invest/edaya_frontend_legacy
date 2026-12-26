import type { StaffEntry } from '$lib/application/session-bootstrap';
import type { SessionKind } from '$lib/auth/account-actor';
import type { SessionSnapshot } from '$lib/auth/types';
import type { ServerOnboardingAccountStatus } from '$lib/onboarding/types';
import { appPath } from '$lib/navigation/app-navigation';
import { onboardingStepUrl } from '$lib/onboarding/navigation';
import { onboardingResumePath } from '$lib/onboarding/resume-onboarding';

export const ONBOARDING_PATH = onboardingStepUrl(1);

export function resolveLinkedActorPath(
	session?: SessionSnapshot | null,
	context?: {
		sessionKind?: SessionKind | null;
	},
): string {
	const kind = session?.kind ?? context?.sessionKind;

	if (kind === 'staff') {
		return appPath('/(app)/dashboard');
	}

	// Linked teachers, guardians, and students use portal apps — staff webapp redirects to login.
	if (kind === 'teacher' || kind === 'guardian' || kind === 'student') {
		return appPath('/login');
	}

	return appPath('/(app)/school/students/[[id]]');
}

export interface ClassEntry extends StaffEntry {
	from: URL;
	origin: string;
}

export interface PostAuthOptions {
	classEntry?: ClassEntry;
	sessionId?: string;
	session: SessionSnapshot | null;
	pendingOnboarding: boolean;
	authUserId?: string | null;
}

export function resolvePostAuthPath(options: PostAuthOptions & {
	sessionKind?: SessionKind | null;
	serverOnboardingStatus?: ServerOnboardingAccountStatus | null;
	onboardingStatusUnknown?: boolean;
}): string {
	if (options.pendingOnboarding) {
		return ONBOARDING_PATH;
	}

	if (!options.session) {
		return appPath('/login');
	}

	if (options.onboardingStatusUnknown) {
		return resolveLinkedActorPath(options.session, {
			sessionKind: options.sessionKind ?? options.session.kind,
		});
	}

	const kind = options.sessionKind ?? options.session.kind;
	if (kind === 'staff') {
		const resumePath = onboardingResumePath(
			options.authUserId,
			options.session.schoolId,
			options.serverOnboardingStatus,
		);
		if (resumePath) {
			return resumePath;
		}

		const { classEntry, session } = options;
		if (classEntry && session.kind === 'staff'
			&& classEntry.sessionId === options.sessionId && classEntry.authUserId === options.authUserId
			&& classEntry.actorId === session.actorId && classEntry.schoolId === session.schoolId
			&& classEntry.from.origin === classEntry.origin) {
			const { pathname, search, hash } = classEntry.from;
			// Attendance sheet IDs contain colons. Keep the original encoding in the destination.
			if (/^\/classes\/[\w-]+(?:\/[\w:-]+)+$/.test(pathname.replace(/%3A/gi, ':'))) {
				const schooling = hash === '#schooling' && /\/students\/[\w-]+\/profile$/.test(pathname);
				return pathname + search + (schooling ? hash : '');
			}
		}
	}

	return resolveLinkedActorPath(options.session, {
		sessionKind: kind,
	});
}
