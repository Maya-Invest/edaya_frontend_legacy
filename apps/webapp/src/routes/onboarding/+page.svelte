<script lang="ts">
	import { page } from '$app/stores';
	import { authSession } from '$lib/auth/session.svelte';
	import { t } from '$lib/i18n';
	import { onDestroy } from 'svelte';
	import { get } from 'svelte/store';
	import OnboardingShell from './components/OnboardingShell.svelte';
	import OnboardingStepContent from './components/OnboardingStepContent.svelte';
	import { onboardingActions } from './composition';
	import { onboardingContext } from './context.svelte';
	import {
		OnboardingWizardState,
		setOnboardingWizardState,
	} from './onboarding-wizard-state.svelte';

	const wizard = new OnboardingWizardState(() => $page.url, onboardingActions);
	setOnboardingWizardState(wizard);
	onDestroy(() => wizard.dispose());
	$effect(() => {
		if (onboardingContext.initialized)
			wizard.loadDataset(authSession.authUserId, onboardingContext.draft.school.country, onboardingContext.draft.structure.dataset);
	});

	const busyMessage = $derived.by(() => {
		if (!wizard.busy) {
			return null;
		}
		if (wizard.provisionPhase === 'bootstrap') {
			return get(t)('onboarding.provision.phase.bootstrap');
		}
		if (wizard.provisionPhase === 'provision' || wizard.currentStep === 4) {
			return get(t)('onboarding.provision.phase.provision');
		}
		return get(t)('onboarding.provision.busy');
	});

	$effect(() => {
		wizard.initAuthUser(authSession.authUserId);
	});

	$effect(() => {
		void wizard.maxReachedStep;
		void $page.url;
		wizard.enforceStepAccess();
		const timer = setInterval(() => wizard.enforceStepAccess(), 250);
		return () => clearInterval(timer);
	});

	$effect(() => {
		void authSession.isLoggedIn;
		void authSession.serverOnboardingStatus?.wizardCompleted;
		void wizard.syncServerStatusOnce();
	});
</script>

{#if onboardingContext.initialized && !onboardingContext.draft.creationInvitationId && !authSession.schoolId}
	<section class="mx-auto max-w-lg space-y-4 p-6"><h1 class="font-display text-2xl">{$t('onboarding.invitationRequired')}</h1><p>{$t('onboarding.invitationRequiredHint')}</p><button class="rounded-md bg-primary px-4 py-2 text-primary-foreground" onclick={() => wizard.signOut()}>{$t('auth.signOut')}</button></section>
{:else if onboardingContext.initialized}
	<OnboardingShell
		currentStep={wizard.currentStep}
		maxReachedStep={wizard.maxReachedStep}
		canAdvance={wizard.canAdvance}
		canGoBack={wizard.canGoBack}
		showSkip={wizard.showSkip}
		showContinue={wizard.showContinue}
		showFinish={wizard.showFinish}
		canFinish={wizard.canFinish}
		showSkipOnboarding={wizard.showSkipOnboarding}
		canSkipOnboarding={wizard.canSkipOnboarding}
		busy={wizard.busy}
		busyMessage={busyMessage}
		actionError={wizard.lastActionError}
		provisionProgressVisible={wizard.provisionProgressVisible}
		provisionPercent={wizard.provisionPercent}
		provisionActiveStepId={wizard.provisionActiveStepId}
		provisionCompletedIds={wizard.provisionCompletedIds}
		provisionSteps={wizard.provisionSteps}
		provisionSucceeded={wizard.provisionSucceeded}
		bootstrapRecoveryNeeded={wizard.bootstrapRecoveryNeeded}
		onBack={() => wizard.goBack()}
		onContinue={() => void wizard.goNext()}
		onFinish={() => void wizard.finishOnboarding()}
		onSkipOnboarding={() => void wizard.skipOnboarding()}
		onSkip={() => wizard.skipStep()}
		onStepSelect={step => wizard.navigateToStep(step)}
		onSignOut={() => void wizard.signOut()}
	>
		<OnboardingStepContent step={wizard.currentStep} busy={wizard.busy} />
	</OnboardingShell>
{/if}
