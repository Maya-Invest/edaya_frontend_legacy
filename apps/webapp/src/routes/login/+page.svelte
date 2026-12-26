<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/stores';

	import {
		isGuardianPortalGateUrl,
		GUARDIAN_PORTAL_GATE_BANNER_TEST_ID,
	} from '$lib/auth/guardian-portal-gate';
	import {
		isStudentPortalGateUrl,
		STUDENT_PORTAL_GATE_BANNER_TEST_ID,
	} from '$lib/auth/student-portal-gate';
	import {
		isTeacherPortalGateUrl,
		TEACHER_PORTAL_GATE_BANNER_TEST_ID,
	} from '$lib/auth/teacher-portal-gate';
	import ApiConnectionBanner from '$lib/components/auth/ApiConnectionBanner.svelte';
	import AuthSplitShell from '$lib/components/auth/AuthSplitShell.svelte';
	import LoginPanelHost from '$lib/components/auth/login/LoginPanelHost.svelte';
	import SignupPanel from '$lib/components/auth/signup/SignupPanel.svelte';
	import AppLoading from '$lib/components/layout/AppLoading.svelte';
	import { isDemoLoginEnabled } from '$lib/env/app-env';
	import { t } from '$lib/i18n';
	import { onDestroy, onMount } from 'svelte';
	import { loginPage } from './login-composition';

	const state = loginPage(() => $page.url);
	const urlState = $derived(state.urlState);
	const showDemoLink = $derived(isDemoLoginEnabled());
	const showTeacherPortalGate = $derived(isTeacherPortalGateUrl($page.url));
	const showGuardianPortalGate = $derived(isGuardianPortalGateUrl($page.url));
	const showStudentPortalGate = $derived(isStudentPortalGateUrl($page.url));

	onMount(() => {
		void state.loadCapabilities();
	});
	afterNavigate(state.enter);
	onDestroy(state.dispose);

	function handleSwitchToSignIn(prefillEmail: string) {
		if (prefillEmail)
			state.email = prefillEmail;
		state.navigate({ panel: 'signin', method: 'email-otp', stage: 'form' });
	}
</script>

{#if state.checkingSavedSession}
	<AppLoading />
{:else}
	<AuthSplitShell
		activePanel={urlState.panel}
		showSignup={state.showSignupPanel}
		onPanelChange={(panel) => {
			state.navigate({ panel, stage: 'form' });
		}}
	>
		{#snippet signup()}
			{#if state.apiChecking}
				<p role="status" class="text-sm text-muted-foreground">{$t('dataState.loading')}</p>
			{:else if state.showSignup}
				<ApiConnectionBanner connected={state.apiConnected} checking={state.apiChecking} />
				<SignupPanel
					active={urlState.panel === 'signup'}
					bind:email={state.email}
					apiConnected={state.apiConnected}
					onSwitchToSignIn={handleSwitchToSignIn}
					stage={urlState.panel === 'signup' && urlState.stage === 'verification'
						? 'verification'
						: 'form'}
					onStageChange={stage => state.navigate({ panel: 'signup', stage })}
				/>
			{/if}
		{/snippet}

		{#snippet signin()}
			{#if showTeacherPortalGate}
				<div
					class="mb-4 rounded-collection border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-foreground"
					role="status"
					data-testid={TEACHER_PORTAL_GATE_BANNER_TEST_ID}
				>
					{$t('auth.teacherPortalGateHint')}
				</div>
			{/if}
			{#if showGuardianPortalGate}
				<div
					class="mb-4 rounded-collection border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-foreground"
					role="status"
					data-testid={GUARDIAN_PORTAL_GATE_BANNER_TEST_ID}
				>
					{$t('auth.guardianPortalGateHint')}
				</div>
			{/if}
			{#if showStudentPortalGate}
				<div
					class="mb-4 rounded-collection border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-foreground"
					role="status"
					data-testid={STUDENT_PORTAL_GATE_BANNER_TEST_ID}
				>
					{$t('auth.studentPortalGateHint')}
				</div>
			{/if}
			<ApiConnectionBanner connected={state.apiConnected} checking={state.apiChecking} />

			<LoginPanelHost
				active={urlState.panel === 'signin'}
				bind:email={state.email}
				activeMethod={urlState.method}
				apiConnected={state.apiConnected}
				onMethodChange={method => state.navigate({ method, stage: 'form' })}
				stage={urlState.panel === 'signin' && urlState.stage === 'code' ? 'code' : 'form'}
				onStageChange={stage => state.navigate({ panel: 'signin', stage })}
			/>
		{/snippet}

		{#snippet footer()}
			<a class="font-medium text-primary hover:underline" href={resolve('/support')}>{$t('school.support')}</a>
			{#if showDemoLink}
				<p class="text-muted-foreground">
					{$t('auth.exploringQuestion')}
					<a
						href={resolve('/login/demo')}
						class="font-medium text-primary hover:underline"
					>
						{$t('auth.demoLoginLink')}
					</a>
				</p>
			{/if}
		{/snippet}
	</AuthSplitShell>
{/if}
