<script lang="ts">
	import type { components } from '$lib/api/schema';
	import Button from '$lib/components/ui/button/button.svelte';
	import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
	import FormModal from '$lib/components/ui/FormModal.svelte';
	import Input from '$lib/components/ui/input/input.svelte';
	import Label from '$lib/components/ui/label/label.svelte';
	import PermissionGate from '$lib/components/ui/PermissionGate.svelte';
	import SelectField from '$lib/components/ui/SelectField.svelte';
	import { accountLinks } from '$lib/composition/account-linking';
	import { t } from '$lib/i18n';
	import { Mail, ShieldCheck, User } from '$lib/icons';
	import { tick, untrack } from 'svelte';
	import { AccountLinkingState } from './account-linking-state.svelte';

	type InvitationKind = components['schemas']['SendAccountInvitationCommand']['kind'];
	const { kind, targetId, subjectId = null, contactEmail = '', contactPhone = '', displayName, flat = false }: {
		kind: InvitationKind;
		targetId: string;
		subjectId?: string | null;
		contactEmail?: string;
		contactPhone?: string;
		displayName: string;
		flat?: boolean;
	} = $props();
	const state = new AccountLinkingState(() => ({ kind, targetId, subjectId, contactEmail, contactPhone, displayName }), accountLinks);
	// Refreshing the same profile must preserve its open invitation dialog.
	const invitationTarget = $derived(JSON.stringify([kind, targetId, subjectId]));
	const linkStatus = $derived(state.linkStatus);
	const controlId = $props.id();
	async function restoreRevokeFocus(event: Event) {
		event.preventDefault();
		await tick();
		const button = document.getElementById(`${controlId}-revoke`) ?? document.getElementById(`${controlId}-send`);
		if (button instanceof HTMLButtonElement && !button.disabled)
			button.focus();
		else
			document.getElementById(`${controlId}-status`)?.focus();
	}
	$effect(() => {
		void invitationTarget;
		untrack(() => {
			void state.loadPending();
		});
		return () => state.cancelPending();
	});
	const statusLabel = $derived(linkStatus === 'linked'
		? $t('invitation.status.linked')
		: linkStatus === 'reissue_required'
		? $t('profile.invitationStatus.reissue_required')
		: linkStatus === 'pending'
		? $t('invitation.status.pending')
		: $t('invitation.status.notLinked'));
	const statusTone = $derived(linkStatus === 'linked'
		? 'text-emerald-700 bg-emerald-500/10 border-emerald-500/20'
		: linkStatus === 'pending' || linkStatus === 'reissue_required'
		? 'text-amber-800 bg-amber-500/10 border-amber-500/20'
		: 'text-muted-foreground bg-secondary/50 border-border');
</script>

<div data-testid="account-linking" class={flat ? 'space-y-4' : 'space-y-3 rounded-collection border border-border bg-card px-4 py-3'}>
	<div class="flex items-start justify-between gap-3">
		<div class="space-y-1">
			{#if !flat}<Label class="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
				{$t('invitation.accountSection')}
			</Label>{/if}
			<p class="text-sm text-muted-foreground">{$t('invitation.accountHint')}</p>
		</div>
		<span id={`${controlId}-status`} tabindex="-1" class={`inline-flex items-center gap-1 ${flat ? 'rounded' : 'rounded-full'} border px-2.5 py-1 text-[11px] font-medium ${statusTone}`}>
			{#if linkStatus === 'linked'}
				<ShieldCheck class="h-3.5 w-3.5" />
			{:else if linkStatus !== 'not_linked'}
				<Mail class="h-3.5 w-3.5" />
			{:else}
				<User class="h-3.5 w-3.5" />
			{/if}
			{statusLabel}
		</span>
	</div>

	{#if linkStatus !== 'linked'}
		<PermissionGate permission="ACCESS_CONTROL_MANAGE" mode="disable" tooltip={$t('invitation.permissionRequired')}>
			{#snippet children({ disabled, title })}
				<div class="flex flex-wrap gap-2">
					{#if state.methodsError}
						<Button variant="outline" onclick={() => state.loadPending()}>{$t('common.retry')}</Button>
					{:else if !state.pendingLoading && !state.methodsLoading && !state.canInvite}
						<p role="status" class="text-sm text-muted-foreground">{$t('notificationTemplates.methodUnavailable')}</p>
					{/if}
					{#if linkStatus === 'not_linked'}
						<Button
							type="button"
							size="sm"
							variant="outline"
							disabled={disabled || state.busy || !state.canInvite}
							title={title}
							id={`${controlId}-send`}
							onclick={() => state.openDelivery('send')}
						>
							<Mail class="mr-1.5 h-3.5 w-3.5" />
							{$t('invitation.send')}
						</Button>
					{:else}
						<Button
							type="button"
							size="sm"
							variant="outline"
							disabled={disabled || state.busy || !state.canInvite}
							title={title}
							onclick={() => state.openDelivery('resend')}
						>
							{$t('invitation.resend')}
						</Button>
						<Button
							type="button"
							size="sm"
							variant="ghost"
							disabled={disabled || state.busy || !state.pendingDelivery}
							title={state.pendingDelivery ? title : $t('dataState.loading')}
							id={`${controlId}-revoke`}
							onclick={state.requestRevoke}
						>
							{$t('invitation.revoke')}
						</Button>
					{/if}
				</div>
			{/snippet}
		</PermissionGate>

	{/if}
	<PermissionGate permission="ACCESS_CONTROL_MANAGE">
		<details class="space-y-2 rounded-collection border p-3" ontoggle={(event) => {
			state.historyOpen = event.currentTarget.open;
			if (state.historyOpen)
				void state.loadHistory();
		}}>
			<summary class="cursor-pointer text-sm font-medium">{$t('profile.invitationHistory')}</summary>
			{#if state.historyLoading}<p class="text-xs">{$t('dataState.loading')}</p>{:else if state.historyError}<p class="text-xs" role="alert">{$t('dataState.error')}</p>{:else if !state.history.length}<p class="text-xs">{$t('profile.notProvided')}</p>{:else}
				{#each state.history as invitation (invitation.id)}
					<dl class="space-y-1 rounded-collection border p-2 text-xs">
						<div><dt class="text-muted-foreground">{$t('common.status')}</dt><dd>{$t(`profile.invitationStatus.${invitation.status}`)}</dd></div>
						<div><dt class="text-muted-foreground">{$t('profile.contactMethods')}</dt><dd>{invitation.contactChannel === 'email' ? $t('auth.emailLabel') : invitation.phoneMethod === 'whatsapp' ? 'WhatsApp' : 'SMS'} · {invitation.contactValue} · {$t(`invitation.deliveryStatus.${invitation.deliveryStatus}`)}</dd></div>
						<div><dt class="text-muted-foreground">{$t('profile.createdAt')}</dt><dd>{String(invitation.createdAt)} · {invitation.createdByStaffId}</dd></div>
						<div><dt class="text-muted-foreground">{$t('profile.invitationExpiry')}</dt><dd>{String(invitation.expiresAt)}</dd></div>
						{#if invitation.lastSentAt}<div><dt class="text-muted-foreground">{$t('profile.lastSentAt')}</dt><dd>{String(invitation.lastSentAt)}</dd></div>{/if}
						{#if invitation.acceptedAt}<div><dt class="text-muted-foreground">{$t('profile.acceptedAt')}</dt><dd>{String(invitation.acceptedAt)}</dd></div>{/if}
					</dl>
				{/each}
			{/if}
		</details>
	</PermissionGate>
</div>

<FormModal bind:open={state.deliveryOpen} title={$t('invitation.delivery')} submitLabel={$t(state.deliveryAction === 'resend' ? 'invitation.resend' : 'invitation.send')} busy={state.busy} submitDisabled={(!state.address.trim() && !state.canKeepDestination) || !state.eligible} onSubmit={state.submitDelivery}>
	<Label for="invitation-method">{$t('invitation.deliveryMethod')}</Label>
	<SelectField id="invitation-method" value={state.method} onchange={event => state.chooseMethod(event.currentTarget.value as typeof state.method)} disabled={state.busy}>
		<option value="email" disabled={!state.emailEnabled}>{$t('auth.emailLabel')}</option>
		{#if state.method !== 'email' && !state.phoneMethods.includes(state.method)}<option value={state.method} disabled>{state.method === 'sms' ? 'SMS' : 'WhatsApp'}</option>{/if}
		{#each state.phoneMethods as method (method)}<option value={method}>{method === 'sms' ? 'SMS' : 'WhatsApp'}</option>{/each}
	</SelectField>
	<Label for="invitation-address">{$t(state.method === 'email' ? 'auth.emailLabel' : 'invitation.phoneNumber')}</Label>
	<Input id="invitation-address" type={state.method === 'email' ? 'email' : 'tel'} bind:value={state.address} oninput={() => state.eligible = true} onblur={() => void state.checkAddress()} required={!state.canKeepDestination} aria-describedby={state.canKeepDestination ? 'invitation-keep-address' : undefined} disabled={state.busy} />
	{#if state.canKeepDestination && state.pendingDelivery}<p id="invitation-keep-address" class="text-sm text-muted-foreground">{$t('invitation.keepAddress', { address: state.pendingDelivery.address })}</p>{/if}
	{#if !state.eligible}<p role="status" class="text-sm text-muted-foreground">{$t('notificationTemplates.methodUnavailable')}</p>{/if}
</FormModal>

<ConfirmModal
	open={state.revokeTarget !== null}
	onOpenChange={(open) => {
		if (!open)
			state.revokeTarget = null;
	}}
	title={$t('invitation.revokeTitle')}
	description={$t('invitation.revokeConsequence')}
	target={state.revokeTarget ? [state.revokeTarget.name, state.revokeTarget.address].filter(Boolean).join(' · ') : undefined}
	confirmLabel={$t('invitation.revoke')}
	errorMessage={state.revokeError}
	busy={state.busy}
	onConfirm={state.confirmRevoke}
	onCloseAutoFocus={restoreRevokeFocus}
/>
