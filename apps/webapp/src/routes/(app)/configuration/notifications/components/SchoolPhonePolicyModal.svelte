<script lang="ts">
	import type { SchoolNotificationSettings } from '$lib/api/notification-templates-data';
	import Button from '$lib/components/ui/button/button.svelte';
	import Checkbox from '$lib/components/ui/checkbox/checkbox.svelte';
	import FormModal from '$lib/components/ui/FormModal.svelte';
	import { t } from '$lib/i18n';
	import { onMount, untrack } from 'svelte';
	import { getNotificationsPageState } from '../notifications-page.svelte';

	let { open = $bindable(false), settings }: { open?: boolean; settings: SchoolNotificationSettings } = $props();
	const pageState = getNotificationsPageState();
	type Policy = NonNullable<SchoolNotificationSettings['phonePolicy']>;
	type Purpose = keyof Policy;
	type Method = 'sms' | 'whatsapp';
	const purposes = ['business', 'invitation'] as const;
	const initial = untrack(() => settings);
	function supported(purpose: Purpose): Policy[Purpose] {
		return initial.phonePolicy?.[purpose].allowed.includes('whatsapp')
			? { allowed: ['whatsapp'], default: 'whatsapp' }
			: { allowed: [], default: null };
	}
	const original: Policy = { business: supported('business'), invitation: supported('invitation') };
	const draft = $state<Policy>($state.snapshot(original));
	let available = $state<Record<Purpose, Method[]> | null>(null);
	let failed = $state(false);
	let busy = $state(false);
	const dirty = $derived(JSON.stringify(draft) !== JSON.stringify(original));
	/** Health from the adapters that send; a configured but unhealthy method is flagged, not hidden. */
	function unhealthyReason(purpose: Purpose, method: Method): string | undefined {
		const row = pageState.availability?.adapters.find(entry => entry.purpose === purpose && entry.channel === method);
		return row?.configured && !row.healthy ? row.reason : undefined;
	}

	async function load() {
		failed = false;
		try {
			available = await pageState.readPhoneMethods();
		}
		catch { failed = true; }
	}
	onMount(() => {
		void load();
	});

	async function save() {
		if (busy || !dirty || !available || pageState.schoolId !== initial.schoolId)
			return;
		busy = true;
		try {
			const result = await pageState.updateSettings({ phonePolicy: $state.snapshot(draft), expectedUpdatedAt: initial.updatedAt ?? null });
			if (result)
				open = false;
		}
		finally { busy = false; }
	}
</script>

<FormModal bind:open title={$t('notificationTemplates.phonePolicy')} submitLabel={$t('common.save')} cancelLabel={$t('common.cancel')} {busy} {dirty} submitDisabled={!available || !dirty} onSubmit={save}>
	{#if failed}
		<p role="alert">{$t('dataState.unavailableDescription')}</p>
		<Button variant="outline" onclick={load}>{$t('common.retry')}</Button>
	{:else if !available}
		<p role="status">{$t('dataState.loading')}</p>
	{:else}
		{#each purposes as purpose (purpose)}
			<fieldset disabled={busy} class="space-y-2">
				<legend class="text-sm font-semibold">{$t(purpose === 'business' ? 'notificationTemplates.businessMethods' : 'notificationTemplates.invitationMethods')}</legend>
				<label class="flex min-h-11 items-center gap-2 text-sm">
					<Checkbox checked={draft[purpose].allowed.includes('whatsapp')} disabled={!available[purpose].includes('whatsapp') && !draft[purpose].allowed.length} onCheckedChange={checked => draft[purpose] = checked ? { allowed: ['whatsapp'], default: 'whatsapp' } : { allowed: [], default: null }} />
					WhatsApp
					{#if !available[purpose].includes('whatsapp')}<span class="text-muted-foreground">{$t('notificationTemplates.methodUnavailable')}</span>
					{:else if unhealthyReason(purpose, 'whatsapp')}<span class="text-destructive">{$t(`notificationTemplates.availabilityReason.${unhealthyReason(purpose, 'whatsapp')}`)}</span>{/if}
				</label>
			</fieldset>
		{/each}
	{/if}
</FormModal>
