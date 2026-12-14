<script lang="ts">
	import { resolve } from '$app/paths';
	import TermsAcceptance from '$lib/components/auth/TermsAcceptance.svelte';
	import LanguageSelector from '$lib/components/layout/LanguageSelector.svelte';
	import BrandLogo from '$lib/components/ui/BrandLogo.svelte';
	import Button from '$lib/components/ui/button/button.svelte';
	import Input from '$lib/components/ui/input/input.svelte';
	import Label from '$lib/components/ui/label/label.svelte';
	import { composePasswordless } from '$lib/composition/passwordless';
	import { lang, t } from '$lib/i18n';
	import PasswordlessPanel from '$lib/smart-components/passwordless-panel/PasswordlessPanel.svelte';
	import { composeInvitation } from './composition';
	import { createInvitationState } from './state.svelte';

	const state = createInvitationState(composePasswordless(), composeInvitation());
</script>

<main class="min-h-screen bg-background px-4 py-8">
	<div class="mx-auto min-w-0 max-w-md space-y-5 rounded-collection bg-card p-4 [overflow-wrap:anywhere] sm:p-6">
		<div class="flex flex-wrap items-center justify-between gap-2"><BrandLogo /><LanguageSelector /></div>
		<h1 tabindex="-1" bind:this={state.heading} class="font-display text-2xl font-semibold">{$t('invitation.accept.title')}</h1>
		{#if state.error}<p role="alert" class="text-sm text-destructive">{$t(state.error)}</p>{/if}

		{#if state.loading && !state.review && !state.accepted}
			<p role="status" class="text-sm text-muted-foreground">{$t('dataState.loading')}</p>
		{:else if state.accepted}
			<p role="status">{$t('invitation.accept.success')}</p>
			{#if state.accepted.recoveryCodes?.length}<p>{$t('invitation.recovery')}</p><pre data-sensitive class="whitespace-pre-wrap break-all">{state.accepted.recoveryCodes.join('\n')}</pre>{/if}
			<Button class="h-auto min-h-12 max-w-full whitespace-normal" onclick={state.loadWorkspace}>{$t(state.error ? 'invitation.refresh' : 'auth.continue')}</Button>
		{:else if state.signIn}
			<PasswordlessPanel bind:email={state.signInContact} enroll={state.enroll} onComplete={state.resume} onReauthenticationRequired={() => state.enroll = false} />
		{:else if state.mobileRole && state.review}
			<p class="font-medium">{state.review.schoolName} · {$t(`invitation.kind.${state.mobileRole}`)}</p>
			<p class="text-sm text-muted-foreground">{state.review.maskedContact}</p>
			<div class="space-y-3 rounded-lg border border-border bg-muted/40 p-4">
				<h2 class="font-display text-lg font-semibold">{$t(`invitation.mobileApp.title.${state.mobileRole}`)}</h2>
				<p class="text-sm text-muted-foreground">{$t(`invitation.mobileApp.hint.${state.mobileRole}`)}</p>
				<div class="flex flex-col gap-2">
					{#if state.storeUrls?.ios}
						<a href={state.storeUrls.ios} rel="noreferrer noopener" target="_blank" class="inline-flex min-h-12 items-center justify-center rounded-md bg-primary px-4 py-2 text-center text-sm font-medium text-primary-foreground">{$t('invitation.mobileApp.appStore')}</a>
					{/if}
					{#if state.storeUrls?.android}
						<a href={state.storeUrls.android} rel="noreferrer noopener" target="_blank" class="inline-flex min-h-12 items-center justify-center rounded-md bg-primary px-4 py-2 text-center text-sm font-medium text-primary-foreground">{$t('invitation.mobileApp.playStore')}</a>
					{/if}
					{#if !state.storeUrls?.ios && !state.storeUrls?.android}
						<p class="text-sm text-muted-foreground">{$t('invitation.mobileApp.storeComingSoon')}</p>
					{/if}
					<Button type="button" variant="outline" class="h-auto min-h-12 whitespace-normal" onclick={() => window.location.reload()}>{$t('invitation.mobileApp.openApp')}</Button>
					<Button type="button" variant="ghost" class="h-auto min-h-12 whitespace-normal" onclick={state.copyCurrentLink}>{$t(state.copied ? 'invitation.copyInviteLinkSuccess' : 'invitation.copyInviteLink')}</Button>
				</div>
			</div>
		{:else if state.review}
			<p class="font-medium">{state.review.schoolName} · {$t(`invitation.kind.${state.review.kind}`)}</p>
			<p class="text-sm text-muted-foreground">{state.review.maskedContact}</p>
			{#if state.review.action === 'switch_account'}
				<div role="alert" class="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-foreground">
					{state.review.currentAccountMaskedContact
						? $t('invitation.accountMismatchNamed', { account: state.review.currentAccountMaskedContact })
						: $t('invitation.accountMismatch')}
				</div>
			{/if}
			<form class="space-y-4" onsubmit={(event) => {
				event.preventDefault();
				void state.authorize();
			}}>
				{#if state.review.action === 'register'}
					<label class="flex items-start gap-2.5 text-sm">
						<input type="checkbox" class="mt-1 h-4 w-4 rounded border-input" bind:checked={state.contactConfirmed} disabled={state.busy} />
						<span>{$t('invitation.confirmContact', { contact: state.review.maskedContact })}</span>
					</label>
					<TermsAcceptance flow={state.terms} disabled={state.busy} onRetry={() => void state.terms.loadTerms($lang)} />
					{#if state.secret}
						<p>{$t('invitation.authenticator')}</p><code data-sensitive class="break-all">{state.secret}</code>
						<Label for="factor">{$t('auth.verifyCode')}</Label>
						<Input id="factor" inputmode="numeric" maxlength={6} bind:value={state.authenticatorCode} required />
					{/if}
				{/if}
				<Button
					class="h-auto min-h-12 max-w-full whitespace-normal text-center"
					type="submit"
					disabled={state.busy || (state.review.action === 'register' && (!state.contactConfirmed || !state.terms.termsReady))}
				>
					{$t(state.review.action === 'register' ? 'invitation.registerAccept' : state.review.action === 'accept' ? 'invitation.accept.cta' : state.review.action === 'sign_in' ? 'invitation.accept.signIn' : 'invitation.otherAccount')}
				</Button>
			</form>
		{:else}
			<div class="space-y-3">
				<Button type="button" variant="outline" class="h-auto min-h-12 whitespace-normal" onclick={() => void state.verify()}>{$t('invitation.accept.retry')}</Button>
				<div><a href={resolve('/login')} class="text-sm font-medium text-primary hover:underline">{$t('invitation.accept.goToLogin')}</a></div>
			</div>
		{/if}
	</div>
</main>
