<script lang="ts">
	import Button from '$lib/components/ui/button/button.svelte';
	import DataState from '$lib/components/ui/DataState.svelte';
	import DrawerFrame from '$lib/components/ui/DrawerFrame.svelte';
	import FormModal from '$lib/components/ui/FormModal.svelte';
	import Input from '$lib/components/ui/input/input.svelte';
	import ListEntityTable from '$lib/components/ui/ListEntityTable.svelte';
	import ListPageHeader from '$lib/components/ui/ListPageHeader.svelte';
	import PageQuery from '$lib/components/ui/PageQuery.svelte';
	import { lang, t } from '$lib/i18n';
	import { onDestroy, untrack } from 'svelte';
	import { administrationRoute, schoolAdministration } from './composition';
	import { channels, SchoolAdministrationState } from './state.svelte';

	const { minimal = false } = $props<{ minimal?: boolean }>();
	const state = new SchoolAdministrationState(schoolAdministration(), administrationRoute, untrack(() => minimal));
	onDestroy(() => state.dispose());
	function tr(en: string, fr: string) {
		return $lang === 'fr' ? fr : en;
	}
	function channelName(channel: typeof channels[number]) {
		return { email: tr('Email', 'Courriel'), sms: 'SMS', whatsapp: 'WhatsApp', push: 'Push' }[channel];
	}
	function status(value: string) {
		const labels: Record<string, [string, string]> = {
			'pending': ['Pending', 'En attente'],
			'consumed': ['Accepted', 'Accepté'],
			'revoked': ['Revoked', 'Révoqué'],
			'expired': ['Expired', 'Expiré'],
			'queued': ['Queued', 'En file'],
			'sent': ['Sent', 'Envoyé'],
			'failed': ['Failed', 'Échoué'],
			'uncertain': ['Delivery unconfirmed', 'Envoi non confirmé'],
			'open': ['Open', 'Ouvert'],
			'in-progress': ['In progress', 'En cours'],
			'waiting-for-school': ['Waiting for school', 'En attente de l’école'],
			'resolved': ['Resolved', 'Résolu'],
			'closed': ['Closed', 'Fermé'],
			'requested': ['Requested', 'Demandé'],
			'approved': ['Approved', 'Approuvé'],
		};
		return labels[value] ? tr(...labels[value]) : value;
	}
	const columns = $derived([{ key: 'subject', label: tr('Case', 'Dossier'), span: 4 }, { key: 'status', label: tr('Status', 'État'), span: 2 }, { key: 'actions', label: tr('Actions', 'Actions'), span: 2 }]);
</script>
<PageQuery query={state.query} cacheKey={url => url.pathname + url.search} cache={false}>{#snippet children(result)}
	<ListPageHeader title={tr('School administration', 'Administration de l’école')} description={tr('Preferences, ownership and support for your school.', 'Préférences, propriété et assistance de votre école.')} />
	{#if minimal && state.memberships.length}<label class="mb-4 block">{tr('School', 'École')}<select class="rounded-md border border-input bg-background p-2" value={state.membership?.schoolId} onchange={event => state.navigate({ schoolId: event.currentTarget.value, offset: undefined, case: undefined })}>{#each state.memberships as membership (membership.schoolId)}<option value={membership.schoolId}>{membership.schoolName}</option>{/each}</select></label>{/if}
	{#if !minimal}<nav class="mb-5 flex flex-wrap gap-3" aria-label={tr('Administration views', 'Vues d’administration')}><Button variant="outline" onclick={() => state.navigate({ tab: 'preferences', offset: undefined, case: undefined })}>{tr('Preferences', 'Préférences')}</Button>{#if state.isOwner}<Button variant="outline" onclick={() => state.navigate({ tab: 'ownership', offset: undefined, case: undefined })}>{tr('Ownership', 'Propriété')}</Button>{/if}<Button variant="outline" onclick={() => state.navigate({ tab: 'support', offset: undefined, case: undefined })}>{tr('Support', 'Assistance')}</Button></nav>{/if}
	<DataState status={result.status} errorMessage={result.errorMessage}>
		{#if minimal && !state.membership}<p>{tr('No staff school membership is available.', 'Aucune école liée à un compte personnel n’est disponible.')}</p>
		{:else if state.tab === 'preferences' && state.preferences}<section class="space-y-4 rounded-collection border border-border bg-card p-5"><h2 class="font-display text-xl">{tr('Effective preferences', 'Préférences effectives')}</h2><dl class="grid gap-2"><dt>{tr('Automatic account invitations', 'Invitations automatiques de compte')}</dt><dd>{state.preferences.effective.automaticInvitations ? tr('Enabled', 'Activées') : tr('Disabled', 'Désactivées')}</dd><dt>{tr('Teacher quick codes', 'Codes rapides des enseignants')}</dt><dd>{state.preferences.effective.teacherCodes ? tr('Enabled', 'Activés') : tr('Disabled', 'Désactivés')}</dd><dt>{tr('Portrait size limit', 'Taille maximale des portraits')}</dt><dd>{Math.round(state.preferences.effective.profilePhotoMaxBytes / 1024)} KiB</dd></dl><p class="text-sm text-muted-foreground">{tr('Platform restrictions take precedence over school preferences.', 'Les restrictions de la plateforme ont priorité sur les préférences de l’école.')}</p><Button onclick={() => state.edit('preferences')}>{tr('Edit preferences', 'Modifier les préférences')}</Button><p class="text-sm">{tr('Spark policy changes are blocked until Spark support is available.', 'Les changements de politique Spark sont bloqués jusqu’à la disponibilité de sa prise en charge.')}</p></section>
			<section class="mt-4 space-y-3 rounded-collection border border-border bg-card p-5">
				<h2 class="font-display text-xl">{tr('Notification channels', 'Canaux de notification')}</h2>
				{#if !state.preferences.preferences.notifications}
					<p>{tr('Existing delivery rules apply until the owner chooses a default.', 'Les règles actuelles s’appliquent jusqu’au choix d’un canal par le propriétaire.')}</p>
				{:else if !state.preferences.effective.notifications?.preferred}
					<p>{tr('Default messages stay in the inbox.', 'Les messages par défaut restent dans la boîte de réception.')}</p>
				{/if}
				{#each channels as channel (channel)}
					<p><strong>{channelName(channel)}</strong> · {!state.preferences.effective.allowedChannels.includes(channel) ? tr('Locked by platform', 'Bloqué par la plateforme') : state.preferences.effective.notifications?.enabled.includes(channel) === false ? tr('Disabled', 'Désactivé') : tr('Allowed', 'Autorisé')}
						{state.preferences.preferences.notifications?.preferred === channel ? tr(' · Preferred', ' · Préféré') : ''}</p>
				{/each}
				{#if state.isOwner}<Button onclick={() => state.edit('notifications')}>{tr('Edit channels', 'Modifier les canaux')}</Button>{/if}
			</section>
		{:else if state.tab === 'ownership' && state.isOwner}<section class="space-y-4"><p>{tr('The recipient must accept the email invitation before ownership changes. Your staff access is removed by default; your platform role is unaffected.', 'Le destinataire doit accepter l’invitation par courriel pour devenir propriétaire. Votre accès personnel est retiré par défaut ; votre rôle sur la plateforme reste inchangé.')}</p><Button onclick={() => state.edit('transfer')}>{tr('Invite a new owner', 'Inviter un nouveau propriétaire')}</Button>{#each state.transfers as transfer (transfer.id)}<article class="rounded-collection border border-border bg-card p-4"><h3 class="font-semibold">{transfer.email}</h3><p>{status(transfer.status)} · {status(transfer.delivery)} · {transfer.expiresAt}</p>{#if transfer.status === 'pending'}<div class="mt-3 flex gap-2"><Button variant="outline" onclick={() => state.edit('resend', transfer)}>{tr('Resend', 'Renvoyer')}</Button><Button variant="outline" onclick={() => state.edit('revoke', transfer)}>{tr('Revoke', 'Révoquer')}</Button></div>{/if}</article>{/each}</section>
		{:else if state.tab === 'support'}<section class="space-y-5">{#if !state.active}<p role="status" class="rounded-md border border-border bg-muted p-4">{tr('School access is suspended. You can still contact support here.', 'L’accès à l’école est suspendu. Vous pouvez toujours contacter l’assistance ici.')}</p>{/if}<Button onclick={() => state.edit('case')}>{tr('Open support case', 'Ouvrir un dossier d’assistance')}</Button><ListEntityTable rows={state.cases} {columns} listKey="school-administration-support" onRowClick={row => state.navigate({ case: row.id })} emptyLabel={tr('No support cases.', 'Aucun dossier d’assistance.')}>
			{#snippet cell(row, column)}{#if column.key === 'subject'}{row.subject}{:else if column.key === 'status'}{status(row.status)}{:else}<Button variant="outline" size="sm" onclick={() => state.edit('reply', row)}>{tr('Reply', 'Répondre')}</Button>{/if}{/snippet}</ListEntityTable>
			<div class="flex gap-2"><Button variant="outline" disabled={!state.offset} onclick={() => state.navigate({ offset: String(Math.max(0, state.offset - 25)), case: undefined })}>{tr('Previous', 'Précédent')}</Button><Button variant="outline" disabled={state.cases.length < 25 && state.grants.length < 25} onclick={() => state.navigate({ offset: String(state.offset + 25), case: undefined })}>{tr('Next', 'Suivant')}</Button></div>
			<h2 class="font-display text-xl">{tr('Temporary support access', 'Accès temporaire de l’assistance')}</h2><p class="text-sm text-muted-foreground">{tr('Only the current owner can approve. Grants allow the listed reads, never school edits or private records.', 'Seul le propriétaire actuel peut approuver. Les accès autorisent les lectures indiquées, jamais les modifications ni les dossiers privés.')}</p>{#each state.grants as grant (grant.id)}<article class="space-y-2 rounded-collection border border-border bg-card p-4"><p>{tr('Operator', 'Opérateur')} : {grant.operatorId}</p><p>{tr('Case', 'Dossier')} : {grant.caseId}</p><p>{status(grant.status)} · {tr('Expires', 'Expiration')} : {grant.expiresAt}</p><ul>{#each grant.actions as action (action)}<li>{action === 'school.summary' ? tr('School summary', 'Résumé de l’école') : action === 'school.structure' ? tr('Structure counts', 'Totaux de structure') : tr('Onboarding progress', 'Progression de la configuration')}</li>{/each}</ul>{#if state.isOwner && grant.status !== 'revoked'}<div class="flex gap-2">{#if state.active && grant.status === 'requested' && Date.parse(grant.expiresAt) > Date.now()}<Button onclick={() => state.edit('approve-access', grant)}>{tr('Review and approve', 'Vérifier et approuver')}</Button>{/if}<Button variant="outline" onclick={() => state.edit('revoke-access', grant)}>{tr('Revoke', 'Révoquer')}</Button></div>{/if}</article>{/each}</section>{/if}
	</DataState>
{/snippet}</PageQuery>
{#if state.detail}<DrawerFrame label={state.detail.subject} onClose={() => state.navigate({ case: undefined })}><div class="space-y-4 p-6"><div class="flex justify-between gap-3"><h2 class="font-display text-xl">{state.detail.subject}</h2><Button variant="ghost" onclick={() => state.navigate({ case: undefined })}>{$t('common.close')}</Button></div><p class="whitespace-pre-wrap">{state.detail.description}</p>{#each state.detail.replies as reply (reply.id)}<article class="rounded-md border border-border p-3"><small>{reply.createdAt}</small><p class="whitespace-pre-wrap">{reply.text}</p></article>{/each}</div></DrawerFrame>{/if}
{#if state.editing}<FormModal open submitDisabled={state.editing === 'notifications' && !state.channels.preferred && state.channels.enabled.some(c => state.preferences?.effective.allowedChannels.includes(c))} title={tr('School administration change', 'Modification de l’administration de l’école')} busy={state.busy} onCancel={state.close} onOpenChange={(open) => {
	if (!open)
		state.close();
}} onSubmit={state.save}>
	<div class="space-y-4">{#if state.editing === 'notifications' && state.preferences}
		<fieldset class="grid gap-3">
			<legend class="font-semibold">{tr('Notification channels', 'Canaux de notification')}</legend>
			{#each channels as channel (channel)}
				{@const locked = !state.preferences.effective.allowedChannels.includes(channel)}
				<label class="flex items-center gap-3"><input type="checkbox" checked={state.channels.enabled.includes(channel)} disabled={locked} onchange={e => state.toggleChannel(channel, e.currentTarget.checked)} />
					{channelName(channel)} {locked ? tr('· Locked by platform', '· Bloqué par la plateforme') : ''}</label>
			{/each}
		</fieldset>
		<label class="block">{tr('Preferred channel', 'Canal préféré')}
			<select class="block w-full rounded-md border border-input bg-background p-2" bind:value={state.channels.preferred}>
				<option value={null}>{state.channels.enabled.some(c => state.preferences?.effective.allowedChannels.includes(c)) ? tr('Choose a channel', 'Choisir un canal') : tr('Inbox only', 'Boîte de réception uniquement')}</option>
				{#each state.channels.enabled as channel (channel)}
					{@const locked = !state.preferences.effective.allowedChannels.includes(channel)}
					<option value={channel} disabled={locked}>{channelName(channel)} {locked ? tr('(locked)', '(bloqué)') : ''}</option>
				{/each}
			</select>
		</label>
		<p>{tr('Default messages use only this channel. If it is unavailable or the recipient opts out, the message stays in-app.', 'Les messages par défaut utilisent uniquement ce canal. S’il est indisponible ou refusé par le destinataire, le message reste dans l’application.')}</p>
	{:else if state.editing === 'preferences'}{#each [['automaticInvitations', tr('Automatic account invitations', 'Invitations automatiques de compte')], ['teacherCodes', tr('Teacher quick codes', 'Codes rapides des enseignants')]] as [key, label] (key)}<label class="block space-y-2">{label}<select class="block w-full rounded-md border border-input bg-background p-2" value={state.draft[key as 'automaticInvitations' | 'teacherCodes']} onchange={event => state.draft[key as 'automaticInvitations' | 'teacherCodes'] = event.currentTarget.value}><option value="inherit">{tr('Use platform default', 'Utiliser la valeur de la plateforme')}</option><option value="true">{tr('Enable when allowed', 'Activer lorsque permis')}</option><option value="false">{tr('Disable', 'Désactiver')}</option></select></label>{/each}
	{:else if state.editing === 'transfer'}<label class="block space-y-2">{tr('New owner email', 'Courriel du nouveau propriétaire')}<Input type="email" required bind:value={state.draft.email} /></label><label class="block space-y-2">{tr('Email language', 'Langue du courriel')}<select class="rounded-md border border-input bg-background p-2" bind:value={state.draft.locale}><option value="fr">Français</option><option value="en">English</option></select></label><label class="flex gap-2"><input type="checkbox" bind:checked={state.draft.retainOutgoingStaff} />{tr('Keep my staff membership after transfer', 'Conserver mon accès personnel après le transfert')}</label><p>{tr('Issuing a new invitation replaces any pending transfer.', 'Une nouvelle invitation remplace tout transfert en attente.')}</p>
	{:else if state.editing === 'case'}<label class="block space-y-2">{tr('Subject', 'Objet')}<Input required minlength={3} maxlength={200} bind:value={state.draft.subject} /></label><label class="block space-y-2">{tr('Description', 'Description')}<textarea class="min-h-32 w-full rounded-md border border-input bg-background p-3" required minlength="3" maxlength="5000" bind:value={state.draft.description}></textarea></label>
	{:else if state.editing === 'reply'}<label class="block space-y-2">{tr('Reply', 'Réponse')}<textarea class="min-h-32 w-full rounded-md border border-input bg-background p-3" required maxlength="5000" bind:value={state.draft.text}></textarea></label>
	{:else if state.editing === 'approve-access'}<p>{tr('Allow this operator to read the listed information until the deadline?', 'Autoriser cet opérateur à lire les informations indiquées jusqu’à l’échéance ?')}</p><p>{state.targetGrant?.operatorId} · {state.targetGrant?.expiresAt}</p><ul>{#each state.targetGrant?.actions ?? [] as action (action)}<li>{action}</li>{/each}</ul>
	{:else}<p>{state.editing === 'resend' ? tr('Send a new email invitation? The previous link will stop working.', 'Envoyer une nouvelle invitation ? Le lien précédent cessera de fonctionner.') : tr('Revoke this invitation or temporary access immediately?', 'Révoquer immédiatement cette invitation ou cet accès temporaire ?')}</p>{/if}</div>
</FormModal>{/if}
