import { submitCompleteOnboardingStep } from '$lib/onboarding/submit-complete-step';
import { refreshSessionAfterProvision, submitProvisionOnboarding } from '$lib/onboarding/submit-provision-step';
import { fetchServerOnboardingAccountStatus } from '$lib/onboarding/sync-account-status';
import { datasetReadPort } from './adapters/dataset';

export const onboardingActions = {
	datasetReadPort,
	submitCompleteOnboardingStep,
	refreshSessionAfterProvision,
	submitProvisionOnboarding,
	fetchServerOnboardingAccountStatus,
};
