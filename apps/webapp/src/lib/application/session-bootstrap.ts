import type { fetchGuardianNotificationSettings } from '$lib/api/account-data';
import type { fetchSessionStaffProfile } from '$lib/api/staff-data';
import type { persistSelectedSchoolId, pickStaffMembership, readPersistedSchoolId, staffMembershipsFromProfiles } from '$lib/auth/school-membership';
import type { authSession } from '$lib/auth/session.svelte';
import type { SessionSnapshot } from '$lib/auth/types';
import type { loadDraft } from '$lib/onboarding/draft-storage';
import type { persistServerOnboardingStatusToDraft } from '$lib/onboarding/resume-onboarding';
import type { fetchServerOnboardingAccountStatus } from '$lib/onboarding/sync-account-status';
import type { isOnboardingSummaryHold, mergeServerOnboardingStatus } from '$lib/onboarding/wizard-completion-flag';
import type { AuthSnapshot } from '@edaya/web-auth';
import type { navigationStep } from '@edaya/web-auth/performance';
import type { BoundOperation, SchoolAuthorization } from './school-operations';

export interface StaffEntry {
	sessionId: string;
	authUserId: string;
	schoolId: string;
	actorId: string;
}

export interface BootstrapSessionResult {
	staffEntry?: StaffEntry;
	session: SessionSnapshot | null;
	staffProfile: Awaited<ReturnType<typeof fetchSessionStaffProfile>>['profile'] | null;
	guardianSettings: Awaited<ReturnType<typeof fetchGuardianNotificationSettings>> | null;
	pendingOnboarding: boolean;
	onboardingStatusUnknown: boolean;
}

export interface BootstrapSessionOptions {
	/** Discard a login bootstrap if its owning navigation ends before it resolves. */
	signal?: AbortSignal;
	/** Refreshes session data without toggling authSession.ready (avoids full-page loaders). */
	silent?: boolean;
	/** A direct staff workspace visit also needs the authorized academic catalog. */
	warmStaffShell?: boolean;
	preferredStaffSchoolId?: string;
	/** Only the immediately preceding session check in this navigation. */
	verifiedAccount?: AuthSnapshot;
}

export interface SessionBootstrapPort {
	authSession: Pick<typeof authSession, 'clear' | 'isLoggedIn' | 'markLoading' | 'markReady' | 'schoolId' | 'selectStaffMembership' | 'serverOnboardingStatus' | 'setAuthAccountOnly' | 'setFromServer' | 'setOnboardingStatusUnknown' | 'setPendingOnboarding' | 'setServerOnboardingStatus' | 'setStaffMemberships' | 'userId'>;
	getSession: (current: () => boolean) => Promise<{ data: AuthSnapshot | null }>;
	restoreAccount: SessionBootstrapPort['getSession'];
	status: (error: unknown) => number | undefined;
	warmShell: (current: () => boolean) => Promise<void>;
	setSchoolScope: (schoolId: string) => void;
	profiles: SchoolAuthorization<'profiles'>;
	effectiveGrants: SchoolAuthorization<'effectiveGrants'>;
	fetchGuardianNotificationSettings: BoundOperation<typeof fetchGuardianNotificationSettings>;
	fetchSessionStaffProfile: BoundOperation<typeof fetchSessionStaffProfile>;
	loadDraft: typeof loadDraft;
	persistServerOnboardingStatusToDraft: (...args: Parameters<typeof persistServerOnboardingStatusToDraft>) => void;
	fetchServerOnboardingAccountStatus: typeof fetchServerOnboardingAccountStatus;
	isOnboardingSummaryHold: typeof isOnboardingSummaryHold;
	mergeServerOnboardingStatus: typeof mergeServerOnboardingStatus;
	navigationStep: typeof navigationStep;
	persistSelectedSchoolId: typeof persistSelectedSchoolId;
	pickStaffMembership: typeof pickStaffMembership;
	readPersistedSchoolId: typeof readPersistedSchoolId;
	staffMembershipsFromProfiles: typeof staffMembershipsFromProfiles;
}

export function createSessionBootstrap(ports: SessionBootstrapPort) {
	let sessionBootstrapPromise: Promise<BootstrapSessionResult> | null = null;
	/** Bumps when a full bootstrap is reset so in-flight auth-only fetches cannot clobber it. */
	let bootstrapGeneration = 0;

	async function bootstrapSession(
		options: BootstrapSessionOptions = {},
	): Promise<BootstrapSessionResult> {
		const { signal } = options;
		if (signal?.aborted)
			return emptyBootstrapResult();
		if (sessionBootstrapPromise)
			return sessionBootstrapPromise;

		const promise = runBootstrapSession(options).catch((error) => {
			if (sessionBootstrapPromise === promise)
				sessionBootstrapPromise = null;
			throw error;
		});
		sessionBootstrapPromise = promise;
		if (!signal)
			return promise;

		const cancel = () => {
			if (sessionBootstrapPromise !== promise)
				return;
			resetBootstrapSession();
			if (!options.silent)
				ports.authSession.markReady();
		};
		signal.addEventListener('abort', cancel);
		try {
			return await promise;
		}
		finally {
			signal.removeEventListener('abort', cancel);
		}
	}

	function resetBootstrapSession() {
		sessionBootstrapPromise = null;
		bootstrapGeneration += 1;
	}

	function fullSessionBootstrapOwnsAuth(): boolean {
		return ports.authSession.isLoggedIn || sessionBootstrapPromise !== null;
	}

	function emptyBootstrapResult(): BootstrapSessionResult {
		return {
			session: null,
			staffProfile: null,
			guardianSettings: null,
			pendingOnboarding: false,
			onboardingStatusUnknown: false,
		};
	}

	async function runBootstrapSession(
		options: BootstrapSessionOptions = {},
	): Promise<BootstrapSessionResult> {
		const generation = bootstrapGeneration;
		const emptyResult = emptyBootstrapResult();

		const silent = options.silent === true;
		if (!silent) {
			ports.authSession.markLoading();
		}
		try {
			const auth = options.verifiedAccount ?? (await ports.restoreAccount(() => generation === bootstrapGeneration)).data;
			if (generation !== bootstrapGeneration) {
				return emptyResult;
			}
			if (!auth?.session || !auth.user?.id) {
				ports.authSession.clear();
				return emptyResult;
			}

			ports.navigationStep('sessionMs');
			const loginEmail = auth.user.email ?? null;
			const admittedDraft = ports.loadDraft(auth.user.id);
			if (!options.preferredStaffSchoolId && admittedDraft?.creationInvitationId && !admittedDraft.registeredSchoolId) {
				ports.authSession.setPendingOnboarding({ authUserId: auth.user.id, loginEmail });
				return { ...emptyResult, pendingOnboarding: true };
			}
			let profiles;
			try {
				profiles = await ports.profiles();
			}
			catch (error) {
				if (generation !== bootstrapGeneration) {
					return emptyResult;
				}
				if (ports.status(error) === 401) {
					ports.authSession.clear();
					return emptyResult;
				}
				throw error;
			}

			if (generation !== bootstrapGeneration) {
				return emptyResult;
			}

			const staffMemberships = ports.staffMembershipsFromProfiles(profiles.profiles);
			ports.authSession.setStaffMemberships(staffMemberships);

			const selectedStaff = staffMemberships.find(membership => membership.schoolId === options.preferredStaffSchoolId)
				?? ports.pickStaffMembership(staffMemberships, auth.user.id);
			// Capture the choice before the default selection becomes a saved preference.
			const savedSchool = ports.readPersistedSchoolId(auth.user.id);
			const knownSchool = savedSchool ? selectedStaff?.schoolId === savedSchool : staffMemberships.length === 1;
			if (selectedStaff) {
				ports.persistSelectedSchoolId(auth.user.id, selectedStaff.schoolId);
				ports.authSession.selectStaffMembership(selectedStaff);
				ports.setSchoolScope(selectedStaff.schoolId);
			}

			let session: SessionSnapshot;
			try {
				session = await ports.effectiveGrants();
			}
			catch (error) {
				if (generation !== bootstrapGeneration) {
					return emptyResult;
				}
				if ([401, 403].includes(ports.status(error) ?? 0)) {
					if (staffMemberships.length > 0 || profiles.profiles.length > 0) {
						return emptyResult;
					}
					if (!silent) {
						ports.authSession.setPendingOnboarding({
							authUserId: auth.user.id,
							loginEmail,
						});
					}
					return {
						...emptyResult,
						pendingOnboarding: true,
					};
				}
				throw error;
			}

			if (generation !== bootstrapGeneration) {
				return emptyResult;
			}

			ports.navigationStep('authorizationMs');
			let staffProfile = null;
			let guardianSettings = null;
			let subjectId: string | null = null;
			let onboardingStatusUnknown = false;

			if (session?.kind === 'staff') {
				const matchingStaff = selectedStaff?.schoolId === session.schoolId && selectedStaff.actorId === session.actorId;
				if (options.warmStaffShell && matchingStaff) {
					void ports.warmShell(() => generation === bootstrapGeneration && ports.authSession.schoolId === session.schoolId && ports.authSession.userId === session.actorId).catch(() => {
						// The workspace route handles catalog errors and exposes its retry action.
					});
				}
				const [sessionStaffResult, serverOnboardingStatusResult] = await Promise.allSettled([
					ports.fetchSessionStaffProfile(session.actorId, {
						isElevated: session.grants.some(grant => grant.source === 'owner'),
					}),
					ports.fetchServerOnboardingAccountStatus(),
				]);
				if (generation !== bootstrapGeneration) {
					return emptyResult;
				}

				let notificationEmail: string | null = null;
				let notificationPhone: string | null = null;
				if (sessionStaffResult.status === 'fulfilled') {
					staffProfile = sessionStaffResult.value.profile;
					subjectId = sessionStaffResult.value.profile.subjectId ?? null;
					notificationEmail = sessionStaffResult.value.notificationEmail;
					notificationPhone = sessionStaffResult.value.notificationPhone;
				}

				ports.authSession.setFromServer(session, {
					staffProfile,
					guardianSettings,
					subjectId,
					loginEmail,
					authUserId: auth.user.id,
					notificationEmail,
					notificationPhone,
				});

				if (serverOnboardingStatusResult.status === 'fulfilled' && serverOnboardingStatusResult.value) {
					const mergedOnboardingStatus = ports.mergeServerOnboardingStatus(
						ports.authSession.serverOnboardingStatus,
						serverOnboardingStatusResult.value,
					);
					ports.authSession.setServerOnboardingStatus(mergedOnboardingStatus);
					if (mergedOnboardingStatus) {
						ports.persistServerOnboardingStatusToDraft(
							auth.user.id,
							mergedOnboardingStatus,
							session.schoolId,
							{ holdLocalWizardCompleted: ports.isOnboardingSummaryHold(auth.user.id) },
						);
					}
				}
				else {
					onboardingStatusUnknown = true;
					ports.authSession.setOnboardingStatusUnknown(true);
				}

				return {
					session,
					staffEntry: knownSchool && matchingStaff
						? { sessionId: auth.session.id, authUserId: auth.user.id, schoolId: session.schoolId, actorId: session.actorId }
						: undefined,
					staffProfile,
					guardianSettings,
					pendingOnboarding: false,
					onboardingStatusUnknown,
				};
			}
			else if (session?.kind === 'guardian') {
				try {
					guardianSettings = await ports.fetchGuardianNotificationSettings(session.actorId);
					subjectId = guardianSettings?.subjectId ?? null;
				}
				catch {
					onboardingStatusUnknown = true;
				}
			}

			if (generation !== bootstrapGeneration) {
				return emptyResult;
			}

			ports.authSession.setFromServer(session, {
				staffProfile,
				guardianSettings,
				subjectId,
				loginEmail,
				authUserId: auth.user.id,
			});
			if (onboardingStatusUnknown) {
				ports.authSession.setOnboardingStatusUnknown(true);
			}
			return {
				session,
				staffProfile,
				guardianSettings,
				pendingOnboarding: false,
				onboardingStatusUnknown,
			};
		}
		catch (error) {
			if (ports.status(error) === 401) {
				if (generation === bootstrapGeneration) {
					ports.authSession.clear();
				}
				return emptyResult;
			}
			throw error;
		}
		finally {
			if (!silent && generation === bootstrapGeneration) {
				ports.authSession.markReady();
			}
		}
	}

	async function bootstrapAuthOnly(): Promise<void> {
		if (fullSessionBootstrapOwnsAuth()) {
			return;
		}

		const generation = bootstrapGeneration;
		ports.authSession.markLoading();
		try {
			const current = () => generation === bootstrapGeneration && !fullSessionBootstrapOwnsAuth();
			const { data: auth } = await ports.getSession(current);
			if (!current()) {
				return;
			}

			if (!auth?.session || !auth.user?.id) {
				ports.authSession.clear();
				return;
			}

			ports.authSession.setAuthAccountOnly({
				authUserId: auth.user.id,
				loginEmail: auth.user.email ?? null,
			});
		}
		finally {
			if (generation === bootstrapGeneration && !sessionBootstrapPromise) {
				ports.authSession.markReady();
			}
		}
	}

	return { bootstrapSession, bootstrapAuthOnly, resetBootstrapSession };
}
