import { appGoto, appPath, markWizardOnboardingNavigation } from '$lib/navigation/app-navigation';
import { submitCompleteOnboardingStep } from '$lib/onboarding/submit-complete-step';
import { refreshSessionAfterProvision, submitProvisionOnboarding } from '$lib/onboarding/submit-provision-step';
import { fetchServerOnboardingAccountStatus } from '$lib/onboarding/sync-account-status';
import { datasetReadPort } from './adapters/dataset';

export const onboardingActions = {
	appGoto,
	appPath,
	currentHref: () => typeof window === 'undefined' ? undefined : window.location.href,
	replaceStep(next: URL) {
		markWizardOnboardingNavigation();
		history.replaceState(history.state, '', next);
	},
	datasetReadPort,
	submitCompleteOnboardingStep,
	refreshSessionAfterProvision,
	submitProvisionOnboarding,
	fetchServerOnboardingAccountStatus,
};
