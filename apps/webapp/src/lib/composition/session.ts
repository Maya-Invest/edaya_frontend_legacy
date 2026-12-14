import { browser } from '$app/environment';
import { academicContext } from '$lib/academic/context.svelte';
import { directoryCache } from '$lib/api/directory-cache';
import { studentPortraitCache } from '$lib/api/student-portrait-cache';
import { clearAuthGate } from '$lib/auth/auth-gate';
import {
	clearOnboardingSummaryHold,
	clearWizardCompletedInSession,
} from '$lib/onboarding/wizard-completion-flag';
import { accessTokens } from '../auth/bearer-fetch';
import { authClient } from '../auth/client';

import { AuthSession } from '../auth/session-store.svelte';

export const authSession = new AuthSession({
	browser,
	schools: () => academicContext.schools,
	clearDirectory() {
		directoryCache.clear();
		studentPortraitCache.clear();
	},
	clearTokens: () => accessTokens.clear(),
	endAccount(id) {
		clearWizardCompletedInSession(id);
		clearOnboardingSummaryHold(id);
		clearAuthGate();
	},
	signOut: () => authClient.signOut(),
});
