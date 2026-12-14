<script lang="ts">
	import TermsAcceptance from '$lib/components/auth/TermsAcceptance.svelte';
	import Button from '$lib/components/ui/button/button.svelte';
	import Input from '$lib/components/ui/input/input.svelte';
	import Label from '$lib/components/ui/label/label.svelte';
	import SelectField from '$lib/components/ui/SelectField.svelte';
	import { composePasswordless, completePasswordlessSignIn } from '$lib/composition/passwordless';
	import { lang, t } from '$lib/i18n';
	import { getDirtyWork } from '$lib/interaction/dirty-work.svelte';
	import TestOtpPanel from '$testOtpPanel';
	import { onMount, onDestroy, tick, untrack } from 'svelte';
	import { PasswordlessPanelState } from './passwordless-panel-state.svelte';

	let { email = $bindable(''), active = true, recoveryEligible = $bindable(false), apiConnected = true, onComplete = completePasswordlessSignIn, enroll = false, link = false, guard = false, onReauthenticationRequired }:
		{ email?: string; active?: boolean; recoveryEligible?: boolean; apiConnected?: boolean; onComplete?: () => Promise<unknown>; enroll?: boolean; link?: boolean; guard?: boolean; onReauthenticationRequired?: () => void } = $props();
	const phoneInput = $derived(/^[+\d(]/.test(email.trim()) && !email.includes('@'));
	let container: HTMLDivElement;
	import { loginMethods } from '$lib/auth/login-discovery';

	const discover = loginMethods();
	const flow = new PasswordlessPanelState(composePasswordless());
	$effect(() => {
		if (flow.reauthenticationRequired && onReauthenticationRequired)
			untrack(onReauthenticationRequired);
	});
	let previousStep = 'form';
	$effect(() => {
		const step = flow.state;
		if (step !== previousStep) {
			previousStep = step;
			void tick().then(() => container?.querySelector<HTMLElement>('[data-step-focus], input:not([disabled])')?.focus());
		}
	});
	const uid = $props.id();
	$effect(() => {
		flow.setIdentity(email);
	});
	$effect(() => {
		const locale = $lang;
		if (!enroll && !link) {
			untrack(() => {
				void flow.loadTerms(locale);
			});
		}
	});
	$effect(() => {
		if (!active && (flow.registration || flow.busy))
			untrack(() => flow.reset());
	});
	const unregister = getDirtyWork()?.register({
		isDirty: () => guard && (email.length > 0 || recoveryEligible || flow.state !== 'form'),
		discard: () => {
			flow.reset();
			email = '';
			recoveryEligible = false;
		},
	});
	onDestroy(() => unregister?.());
	onMount(() => {
		void flow.loadMethods(discover);
		let ticks = 0;
		const timer = setInterval(() => {
			flow.now = Date.now();
			if (flow.registration && !flow.busy && flow.registration.expiresAt <= flow.now + flow.clockOffset)
				flow.expireRegistration();
			if (++ticks % 3 === 0 && document.visibilityState === 'visible' && container?.getClientRects().length)
				void flow.poll();
		}, 1000);
		return () => {
			clearInterval(timer);
			flow.reset();
		};
	});
	async function completed() {
		if (guard) {
			flow.reset();
			email = '';
		}
		await onComplete();
	}
	function submit() {
		void flow.submit({ email, locale: $lang, recoveryEligible, enroll, link, onComplete: completed });
	}
</script>

<div bind:this={container} class="space-y-4" data-testid="auth-panel" data-purpose={enroll ? 'enroll' : link ? 'link' : 'login'} data-state={flow.state} data-challenge={flow.challenge}>
	{#if flow.error}<div role="alert" class="rounded-collection border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm font-medium text-destructive">{flow.error}</div>{/if}
	{#if flow.retryRequest}<div class="flex flex-wrap gap-2"><Button data-testid="auth-retry" variant="outline" disabled={flow.busy || !apiConnected} onclick={() => void flow.retry(completed)}>{$t('auth.retryRequest')}</Button><Button data-testid="auth-change-contact" variant="link" disabled={flow.busy} onclick={() => flow.reset()}>{$t('auth.changeContact')}</Button></div>{/if}
	{#if flow.state === 'recovery_codes'}
		<p>{$t('auth.saveRecoveryCodes')}</p>
		<pre data-sensitive data-testid="auth-recovery-codes" class="overflow-x-auto rounded-collection bg-secondary p-3 text-xs">{flow.recoveryCodes.join('\n')}</pre>
		<Button onclick={() => void flow.finish()}>{$t('auth.savedRecoveryCodes')}</Button>
	{:else}
		<form class="space-y-4" onsubmit={(event) => {
			event.preventDefault();
			submit();
		}} aria-busy={flow.busy}>
			{#if flow.state === 'form' && !enroll}
				<Label for={`${uid}-identifier`}>{$t(flow.phoneAvailable ? flow.emailAvailable ? 'auth.contactLabel' : 'auth.phoneLabel' : 'auth.emailLabel')}</Label>
				<Input data-testid="auth-identifier" id={`${uid}-identifier`} type="text" inputmode={flow.phoneAvailable && !flow.emailAvailable ? 'tel' : 'email'} bind:value={email} autocomplete="username" autocapitalize="none" spellcheck={false} required disabled={flow.busy || !!flow.retryRequest} />
				{#if flow.phoneAvailable && phoneInput}<p class="text-xs text-muted-foreground">{$t('auth.phoneCountryHint')}</p>{/if}
				{#if phoneInput && flow.eligiblePhoneMethods(email).length > 1}
					<Label for={`${uid}-phone-method`}>{$t('auth.deliveryMethod')}</Label>
					<SelectField id={`${uid}-phone-method`} bind:value={flow.phoneMethod} disabled={flow.busy || !!flow.retryRequest}>
						{#each flow.eligiblePhoneMethods(email) as method (method)}<option value={method}>{method === 'sms' ? 'SMS' : 'WhatsApp'}</option>{/each}
					</SelectField>
				{/if}
				{#if link}<label class="flex gap-2 text-sm"><input type="checkbox" bind:checked={recoveryEligible} />{$t('auth.recoveryEligible')}</label>{/if}
			{:else if flow.state === 'registration_required'}
				<div role="alert" class="space-y-1 rounded-collection border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive">
					<p data-step-focus tabindex="-1" class="font-medium">{$t('auth.noEmailAccount')}</p>
					{#if !flow.registration?.eligible}<p class="text-destructive/90">{$t('auth.invitationGuidance')}</p>{/if}
				</div>
			{:else if flow.state !== 'form'}
				{#if flow.state === 'enrollment_required'}
					<p>{$t('auth.authenticatorSetup')}</p><code data-sensitive data-testid="auth-totp-secret" class="block break-all select-all">{flow.secret}</code>
				{/if}
				<Label for={`${uid}-code`}>{$t(flow.recovery ? 'auth.recoveryCode' : flow.state === 'totp_required' ? 'auth.authenticatorCode' : 'auth.otpLabel')}</Label>
				<Input data-testid="auth-code" id={`${uid}-code`} bind:value={flow.code} autocomplete="one-time-code" required disabled={flow.busy} />
			{/if}
			{#if (flow.state === 'form' || (flow.registration?.eligible && (flow.renewRegistrationConsent || !flow.termsReady))) && !enroll && !link}
				<TermsAcceptance {flow} disabled={flow.busy || !!flow.retryRequest} onRetry={() => void flow.loadTerms($lang)} />
			{/if}
			{#if flow.state === 'form' && flow.secondsRemaining > 0}<p class="text-sm text-muted-foreground">{$t('auth.resendCountdown', { seconds: flow.secondsRemaining })}</p>{/if}
			{#if !flow.retryRequest && (!flow.registration || flow.registration.eligible)}
				<Button data-testid="auth-submit" class="w-full" type="submit" disabled={flow.busy || !apiConnected || (flow.state === 'form' && flow.secondsRemaining > 0) || ((flow.state === 'form' || flow.registration) && !enroll && !link && !flow.termsReady) || (flow.state === 'primary_required' && flow.primary?.lifecycle !== 'pending')}>{$t(flow.registration ? 'auth.createEmailAccount' : flow.state === 'form' ? enroll ? 'auth.enableAuthenticator' : 'auth.sendCode' : 'auth.verifyCode')}</Button>
			{/if}
			{#if flow.registration}
				<Button type="button" variant="link" disabled={flow.busy} onclick={() => {
					flow.reset();
					email = '';
				}}>{$t('auth.useAnotherEmail')}</Button>
			{/if}
		</form>
		{#if flow.state === 'totp_required'}<Button variant="link" onclick={() => {
			flow.recovery = !flow.recovery;
			flow.code = '';
		}}>{$t(flow.recovery ? 'auth.useAuthenticator' : 'auth.useRecoveryCode')}</Button>{/if}
		{#if flow.state === 'primary_required' && !flow.retryRequest}
			<TestOtpPanel
				primary={flow.primary}
				busy={flow.busy}
				now={flow.now + flow.clockOffset}
				onCode={code => (flow.code = code)}
				onClear={(code) => {
					if (flow.code === code)
						flow.code = '';
				}}
			/>
			<p class="text-sm text-muted-foreground">{$t(`auth.delivery.${flow.primary?.channel ?? 'email'}`)}</p>
			<p class="text-sm">{$t('auth.latestCode')}</p>
			{#if flow.primary?.delivery === 'failed'}<div role="alert" class="rounded-collection border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive">{$t('auth.delivery.failed')}</div>{/if}
			{#if flow.primary?.delivery === 'uncertain'}<div role="status" class="rounded-collection border border-highlight/40 bg-highlight-soft px-3.5 py-2.5 text-sm text-foreground">{$t('auth.delivery.uncertain')}</div>{/if}
			{#if flow.primary?.lifecycle === 'expired'}<div role="alert" class="rounded-collection border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive">{$t('auth.codeExpired')}</div>{/if}
			{#if flow.secondsRemaining > 0}<p class="text-sm text-muted-foreground">{$t('auth.resendCountdown', { seconds: flow.secondsRemaining })}</p>{/if}
			<div class="flex flex-wrap gap-2">
				<Button data-testid="auth-resend" variant="link" disabled={!flow.canResend} onclick={() => void flow.resend('resend', completed)}>{$t('auth.resendCode')}</Button>
				{#if flow.primary?.actions.sms}<Button data-testid="auth-sms" variant="link" disabled={!flow.canSms} onclick={() => void flow.resend('sms', completed)}>{$t('auth.sendBySms')}</Button>{/if}
				{#if flow.primary?.alternatives?.includes('whatsapp')}<Button data-testid="auth-whatsapp" variant="link" disabled={!flow.canSwitch('whatsapp')} onclick={() => void flow.resend('whatsapp', completed)}>{$t('auth.sendByWhatsapp')}</Button>{/if}
				<Button data-testid="auth-change-contact" variant="link" disabled={flow.busy} onclick={() => flow.reset()}>{$t('auth.changeContact')}</Button>
			</div>
		{/if}
	{/if}
</div>
