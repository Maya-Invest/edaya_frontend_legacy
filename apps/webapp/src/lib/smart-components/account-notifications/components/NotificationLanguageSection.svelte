<script lang="ts">
	import Button from '$lib/components/ui/button/button.svelte';
	import { composeNotificationLanguage } from '$lib/composition/notification-language';
	import { t } from '$lib/i18n';
	import { onDestroy, onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { NotificationLanguageState } from '../notification-language.svelte';

	const state = new NotificationLanguageState(composeNotificationLanguage());
	const options = [
		{ value: null, label: 'account.notificationLanguage.schoolDefault' },
		{ value: 'fr', label: 'account.notificationLanguage.fr' },
		{ value: 'en', label: 'account.notificationLanguage.en' },
	] as const;

	onMount(() => {
		void state.load(get(t)('account.notificationLanguage.failed'));
	});
	onDestroy(() => state.dispose());

	async function save() {
		await state.save(get(t)('account.notificationLanguage.failed'));
	}
</script>

<section class="space-y-4 border-b border-border p-6" aria-labelledby="notification-language-title" data-testid="notification-language-section">
	<div class="space-y-1">
		<h3 id="notification-language-title" class="text-base font-semibold">{$t('account.notificationLanguage.title')}</h3>
		<p class="text-sm text-muted-foreground">{$t('account.notificationLanguage.description')}</p>
	</div>
	{#if state.needsAuthentication}
		<p role="alert" class="text-sm">{$t('account.notificationLanguage.signInAgain')}</p>
	{:else if !state.loaded && !state.error}
		<p role="status" class="text-sm">{$t('dataState.loading')}</p>
	{:else}
		<fieldset disabled={state.busy || !state.loaded} class="space-y-2">
			<legend class="sr-only">{$t('account.notificationLanguage.title')}</legend>
			{#each options as option (option.value ?? 'default')}
				<label class="flex min-h-11 items-center gap-2 text-sm">
					<input type="radio" name="account-notification-language" checked={state.draft === option.value} onchange={() => (state.draft = option.value)} />
					{$t(option.label)}
				</label>
			{/each}
		</fieldset>
		{#if state.error}<p role="alert" class="text-sm text-destructive">{state.error}</p>{/if}
		<div class="flex gap-2">
			<Button size="sm" disabled={!state.dirty || state.busy} onclick={save}>{$t('common.save')}</Button>
			{#if state.error && !state.loaded}<Button size="sm" variant="outline" onclick={() => state.load(get(t)('account.notificationLanguage.failed'))}>{$t('common.retry')}</Button>{/if}
		</div>
	{/if}
</section>
