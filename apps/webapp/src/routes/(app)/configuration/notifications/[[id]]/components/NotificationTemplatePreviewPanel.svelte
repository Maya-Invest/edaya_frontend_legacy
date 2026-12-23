<script lang="ts">
	import type { NotificationTemplateKey } from '$lib/notification-templates/catalog';
	import type { NotificationPreviewChannel, NotificationTemplatePreview } from '../../notifications-page.svelte';
	import Button from '$lib/components/ui/button/button.svelte';
	import { t } from '$lib/i18n';
	import { isInvitationTemplateKey } from '$lib/notification-templates/catalog';
	import { sanitizeNotificationHtml } from '$lib/notification-templates/sanitize-html';
	import { untrack } from 'svelte';
	import { getNotificationsPageState } from '../../notifications-page.svelte';

	const { templateKey, defaultLocale }: { templateKey: NotificationTemplateKey; defaultLocale: 'fr' | 'en' } = $props();

	const notificationsPage = getNotificationsPageState();
	const channels = $derived<NotificationPreviewChannel[]>(isInvitationTemplateKey(templateKey) ? ['email', 'whatsapp'] : ['inbox', 'email', 'push', 'whatsapp']);
	let channel = $state<NotificationPreviewChannel>(untrack(() => (isInvitationTemplateKey(templateKey) ? 'email' : 'inbox')));
	/** Starts on the school default; switching it only changes this preview and never saves. */
	let locale = $state<'fr' | 'en'>(untrack(() => defaultLocale));
	let preview = $state<NotificationTemplatePreview | null>(null);
	let failed = $state(false);

	$effect(() => {
		const request = { event: templateKey, channel, locale };
		const controller = new AbortController();
		preview = null;
		failed = false;
		notificationsPage.readPreview(request, controller.signal)
			.then((result) => {
				if (!controller.signal.aborted)
					preview = result;
			})
			.catch(() => {
				if (!controller.signal.aborted)
					failed = true;
			});
		return () => controller.abort();
	});

	function channelLabel(value: NotificationPreviewChannel): string {
		if (value === 'whatsapp')
			return 'WhatsApp';
		if (value === 'sms')
			return 'SMS';
		return $t(`notificationTemplates.channel.${value === 'inbox' ? 'in_app' : value}`);
	}
</script>

<div class="space-y-4 rounded-collection border border-border p-4" data-testid="notification-preview">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div role="radiogroup" aria-label={$t('notificationTemplates.previewChannel')} class="flex flex-wrap gap-1">
			{#each channels as option (option)}
				<Button size="sm" variant={option === channel ? 'default' : 'outline'} role="radio" aria-checked={option === channel} onclick={() => (channel = option)}>{channelLabel(option)}</Button>
			{/each}
		</div>
		<div role="radiogroup" aria-label={$t('notificationTemplates.previewLanguage')} class="flex gap-1">
			{#each ['fr', 'en'] as const as option (option)}
				<Button size="sm" variant={option === locale ? 'default' : 'outline'} role="radio" aria-checked={option === locale} onclick={() => (locale = option)}>{option.toUpperCase()}</Button>
			{/each}
		</div>
	</div>

	{#if failed}
		<p role="alert" class="text-sm">{$t('dataState.unavailableDescription')}</p>
	{:else if !preview}
		<p role="status" class="text-sm">{$t('dataState.loading')}</p>
	{:else if !preview.available || !preview.content}
		<p class="text-sm text-muted-foreground">{$t('notificationTemplates.previewUnavailable')}{#if preview.reason} · {$t(`notificationTemplates.availabilityReason.${preview.reason}`)}{/if}</p>
	{:else}
		{@const content = preview.content}
		{#if content.subject}<p class="break-words text-sm font-semibold">{content.subject}</p>{/if}
		{#if content.title}<p class="break-words text-sm font-semibold">{content.title}</p>{/if}
		{#if content.html}
			<div data-testid="notification-email-preview" class="notification-html-preview break-words text-sm">
				<!-- Sanitized semantic markup: the same content screen readers receive. -->
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				{@html sanitizeNotificationHtml(content.html)}
			</div>
		{:else if content.text}
			<p class="whitespace-pre-wrap break-words text-sm">{content.text}</p>
		{/if}
		{#if content.buttons?.length}
			<ul class="flex flex-wrap gap-2 text-sm">
				{#each content.buttons as button, index (index)}<li class="rounded border border-border px-2 py-1">{button.label ?? button.url}</li>{/each}
			</ul>
		{/if}
		{#if content.sms}
			<p class="text-xs text-muted-foreground">{$t('notificationTemplates.smsSegments', { count: content.sms.segments, encoding: content.sms.encoding === 'gsm7' ? 'GSM-7' : 'Unicode' })}</p>
		{/if}
		{#if content.whatsapp}
			<dl class="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
				<div><dt>{$t('notificationTemplates.whatsappTemplate')}</dt><dd class="font-mono">{content.whatsapp.templateName} · {content.whatsapp.language}</dd></div>
				<div><dt>{$t('notificationTemplates.whatsappStatusLabel')}</dt><dd>{$t(`notificationTemplates.whatsappStatus.${content.whatsapp.status}`)}</dd></div>
				<div class="sm:col-span-2"><dt>{$t('notificationTemplates.whatsappParameters')}</dt><dd>{content.whatsapp.parameters.join(' · ')}</dd></div>
			</dl>
		{/if}
	{/if}
</div>

<style>
	.notification-html-preview :global(p) {
		margin: 0 0 0.5rem;
	}

	.notification-html-preview :global(a) {
		color: hsl(var(--primary));
		text-decoration: underline;
	}
</style>
