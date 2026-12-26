import { academicContext } from '$lib/academic/context.svelte';
import {
	fetchGuardianNotificationSettings,
} from '$lib/api/account-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { fetchSessionStaffProfile } from '$lib/api/staff-data';
import { createSessionBootstrap } from '$lib/application/session-bootstrap';
import { authClient, restoreAccount } from '$lib/auth/client';
import {
	persistSelectedSchoolId,
	pickStaffMembership,
	readPersistedSchoolId,
	staffMembershipsFromProfiles,
} from '$lib/auth/school-membership';
import { authSession } from '$lib/auth/session.svelte';
import { loadDraft } from '$lib/onboarding/draft-storage';
import { persistServerOnboardingStatusToDraft } from '$lib/onboarding/resume-onboarding';
import { fetchServerOnboardingAccountStatus } from '$lib/onboarding/sync-account-status';
import {
	isOnboardingSummaryHold,
	mergeServerOnboardingStatus,
} from '$lib/onboarding/wizard-completion-flag';
import { navigationStep } from '@edaya/web-auth/performance';

import { ApiError } from '@maya-invest/edaya-api-client';

export const { bootstrapSession, bootstrapAuthOnly, resetBootstrapSession } = createSessionBootstrap({
	get authSession() { return authSession; },
	getSession: authClient.getSession,
	restoreAccount,
	status: error => error instanceof ApiError ? error.status : undefined,
	async warmShell(current) {
		const { bootstrapAppShell } = await import('$lib/auth/bootstrap-app');
		if (current())
			await bootstrapAppShell();
	},
	setSchoolScope: id => academicContext.setSchoolScope(id),
	profiles: () => getBrowserSchoolClient().authorization.profiles(),
	effectiveGrants: () => getBrowserSchoolClient().authorization.effectiveGrants(),
	fetchGuardianNotificationSettings: (...args) => fetchGuardianNotificationSettings(getBrowserSchoolClient(), ...args),
	fetchSessionStaffProfile: (...args) => fetchSessionStaffProfile(getBrowserSchoolClient(), ...args),
	loadDraft,
	persistServerOnboardingStatusToDraft,
	fetchServerOnboardingAccountStatus,
	isOnboardingSummaryHold,
	mergeServerOnboardingStatus,
	navigationStep,
	persistSelectedSchoolId,
	pickStaffMembership,
	readPersistedSchoolId,
	staffMembershipsFromProfiles,
});
