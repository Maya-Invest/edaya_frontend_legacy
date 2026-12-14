<script lang="ts">
	import { can } from '$lib/auth/platform-session';
	import DetailDialog from '$lib/components/DetailDialog.svelte';
	import MutationDialog from '$lib/components/MutationDialog.svelte';
	import { administration } from '$lib/composition/context';
	import { statusLabel } from '$lib/config/status-labels';
	import { design } from '$lib/design';
	import { t, timestamp } from '$lib/ui.svelte';
	import MailPlus from 'lucide-svelte/icons/mail-plus';
	import OrganizationPager from '../organizations/OrganizationPager.svelte';
	import OrganizationPanel from '../organizations/OrganizationPanel.svelte';
	import DirectoryResults from './DirectoryResults.svelte';
	import { createSchoolsState } from './state.svelte';

	const state = createSchoolsState(administration());
	const groups = $derived(can(state.schools.admission.me, 'PLATFORM_ORGANIZATION_READ'));
	const showDirectory = $derived(groups || state.schools.allowed);
	const showGroups = $derived(groups && state.tab === 'schools');
</script>

<header class="flex flex-wrap items-center justify-between gap-3">
	<div data-theme="edaya-title"><h1 class={design.title}>{t('Schools & Organizations', 'Écoles et organisations')}</h1></div>
	{#if can(state.schools.admission.me, 'PLATFORM_INVITATION_MANAGE')}
		<button class={design.primary} onclick={state.invite}>
			<MailPlus size={17} aria-hidden="true" />{t('Invite by email', 'Inviter par courriel')}
		</button>
	{/if}
</header>
{#if showDirectory && state.invitations.allowed}
	<nav data-theme="edaya-rows"
		class="flex gap-2 w-fit max-w-full flex-wrap"
		aria-label={t('Directory views', 'Vues de l’annuaire')}
	>
		<a
			class={[state.tab === 'schools' ? design.selected : design.tab, 'whitespace-normal']}
			href="/tenants"
			aria-current={state.tab === 'schools' ? 'page' : undefined}
		>
			{t('Directory', 'Annuaire')}
		</a>
		<a
			class={[state.tab === 'invitations' ? design.selected : design.tab, 'whitespace-normal']}
			href="/tenants?tab=invitations"
			aria-current={state.tab === 'invitations' ? 'page' : undefined}
		>
			{t('Creation invitations', 'Invitations de création')}
		</a>
	</nav>
{/if}
{#if showDirectory || state.invitations.allowed}
	<div class="flex flex-col gap-4 xl:flex-row">
		{#if showGroups}<OrganizationPanel directory={state} />{/if}
		{#if state.tab === 'invitations' || state.schools.allowed}<DirectoryResults
			directory={state}
			{groups}
		/>{/if}
	</div>
{:else}
	<p>
		{t(
			'You do not have permission to view this page.',
			'Vous n’avez pas l’autorisation de consulter cette page.',
		)}
	</p>
{/if}

{#if state.schools.selected && state.tab === 'schools'}<DetailDialog
	title={state.schools.selected.name}
	onclose={() => state.schools.select()}
>
	<dl class={design.facts}>
		<dt class={design.recordLabel}>
			{t('Owner account', 'Compte propriétaire')}
		</dt>
		<dd class="min-w-0">{state.schools.selected.ownerSubjectId ?? '—'}</dd>
		<dt class={design.recordLabel}>{t('Created', 'Création')}</dt>
		<dd class="min-w-0">{timestamp(state.schools.selected.createdAt)}</dd>
		<dt class={design.recordLabel}>{t('Organization', 'Organisation')}</dt>
		<dd class="min-w-0">
			{state.organizations.find(row => row.id === state.schools.selected?.policy.organizationId)?.name
				?? state.schools.selected.policy.organizationId
				?? '—'}
		</dd>
		<dt class={design.recordLabel}>
			{t('Access reason', 'Motif de l’état d’accès')}
		</dt>
		<dd class="min-w-0">{state.schools.selected.policy.reason || '—'}</dd>
		<dt class={design.recordLabel}>
			{t('Onboarding step', 'Étape de configuration')}
		</dt>
		<dd class="min-w-0">{state.schools.selected.onboardingStep}</dd>
		<dt class={design.recordLabel}>Spark</dt>
		<dd class="min-w-0">
			{t(
				'Changes blocked: Spark enforcement is unavailable.',
				'Changements bloqués : l’application de la politique par Spark est indisponible.',
			)}
		</dd>
	</dl>
</DetailDialog>{/if}
{#if state.invitations.selected && state.tab === 'invitations'}<DetailDialog
	title={state.invitations.selected.email}
	onclose={() => state.invitations.select()}
>
	<dl class={design.facts}>
		<dt class={design.recordLabel}>{t('School created', 'École créée')}</dt>
		<dd class="min-w-0">{state.invitations.selected.schoolId ?? '—'}</dd>
		<dt class={design.recordLabel}>
			{t('Onboarding completed', 'Configuration terminée')}
		</dt>
		<dd class="min-w-0">
			{state.invitations.selected.onboardingCompleted ? t('Yes', 'Oui') : t('No', 'Non')}
		</dd>
		<dt class={design.recordLabel}>{t('Delivery', 'Envoi')}</dt>
		<dd class="min-w-0">{statusLabel(state.invitations.selected.delivery)}</dd>
	</dl>
	<p>
		{t(
			'Invitation links are sent only to the recipient by email.',
			'Les liens d’invitation sont envoyés uniquement au destinataire par courriel.',
		)}
	</p>
</DetailDialog>{/if}
{#if state.editing && (can(state.schools.admission.me, 'PLATFORM_SCHOOL_MANAGE') || can(state.schools.admission.me, 'PLATFORM_INVITATION_MANAGE'))}<MutationDialog
	title={state.editing === 'school'
		? t('School access', 'Accès à l’école')
		: t('Creation invitation', 'Invitation de création')}
	saving={state.mutation.saving}
	error={state.mutation.error}
	onclose={state.close}
>
	<form
		class="grid gap-4 min-w-0"
		onsubmit={(event) => {
			event.preventDefault();
			void state.save();
		}}
	>
		{#if state.editing === 'school'}<strong>
			{state.schools.rows.find(school => school.id === state.draft.schoolId)?.name}
		</strong>
			<label class={design.check}>
				<input
					class={design.checkbox}
					type="checkbox"
					bind:checked={state.draft.active}
				/>
				{t('School access active', 'Accès à l’école actif')}
			</label>
			<p>
				{t(
					'Suspension blocks school requests and pauses business jobs. Previously issued file links retain their short validity.',
					'La suspension bloque les requêtes de l’école et met en pause ses tâches métier. Les liens de fichiers déjà émis conservent leur courte durée de validité.',
				)}
			</p>
			{#if can(state.schools.admission.me, 'PLATFORM_ORGANIZATION_READ')}
				<input type="search" class={design.input} maxlength={120}
					aria-label={t('Find organization', 'Rechercher une organisation')}
					placeholder={t('Find organization', 'Rechercher une organisation')}
					bind:value={state.organizationQuery} />
				<OrganizationPager directory={state} />
				<label
					class="flex min-w-0 flex-col gap-1"
				>
					{t('Organization', 'Organisation')}
					<select
						data-theme="edaya-field" class={[design.select, 'w-full']}
						disabled={state.organizationsLoading || !!state.organizationsError}
						bind:value={state.draft.organizationId}
					>
						<option value={null}>{t('No organization', 'Aucune organisation')}</option>
						{#each state.organizationOptions as organization (organization.id)}<option
							value={organization.id}
						>
							{organization.name}
						</option>{/each}
					</select>
				</label>
				{#if state.organizationsError}<p role="alert" data-theme="edaya-feedback" class={design.error}>
					{state.organizationsError}
				</p>
					<button
						class={design.secondary}
						type="button"
						onclick={state.refreshOrganizations}
					>
						{t('Retry organizations', 'Réessayer les organisations')}
					</button>{/if}{/if}
			<label class="flex min-w-0 flex-col gap-1">
				{t('Reason', 'Motif')}
				<textarea
					data-theme="edaya-field" class={design.textarea}
					required
					minlength="3"
					maxlength="1000"
					bind:value={state.draft.reason}></textarea>
			</label>
		{:else if state.editing === 'invite'}<label class="flex min-w-0 flex-col gap-1">
			{t('Recipient email', 'Courriel du destinataire')}
			<input
				data-theme="edaya-field" class={[design.input, 'w-full']}
				required
				type="email"
				maxlength="254"
				bind:value={state.email}
			/>
		</label>
			<label class="flex min-w-0 flex-col gap-1">
				{t('Email language', 'Langue du courriel')}
				<select data-theme="edaya-field" class={[design.select, 'w-full']} bind:value={state.locale}>
					<option value="fr">Français</option>
					<option value="en">English</option>
				</select>
			</label>
			<p>
				{t(
					'The recipient can create one school using the school app onboarding.',
					'Le destinataire peut créer une école avec le parcours de configuration de l’application école.',
				)}
			</p>
		{:else}<p>{state.target?.email}</p>
			<p>
				{state.editing === 'resend'
					? t(
						'Send a new invitation email. The previous link becomes invalid.',
						'Envoyer un nouveau courriel d’invitation. Le lien précédent devient invalide.',
					)
					: t(
						'Revoke this invitation. The recipient will no longer be able to create a school with it.',
						'Révoquer cette invitation. Le destinataire ne pourra plus l’utiliser pour créer une école.',
					)}
			</p>{/if}
		<button
			class={state.editing === 'revoke' ? design.destructive : design.primary}
			disabled={state.mutation.saving}
		>
			{state.editing === 'invite' || state.editing === 'resend'
				? t('Send email', 'Envoyer le courriel')
				: t('Confirm', 'Confirmer')}
		</button>
	</form>
</MutationDialog>{/if}
