<script lang="ts">
	import { page } from '$app/state';
	import { can } from '$lib/auth/platform-session';
	import DetailDialog from '$lib/components/DetailDialog.svelte';
	import FilterBar from '$lib/components/FilterBar.svelte';
	import MutationDialog from '$lib/components/MutationDialog.svelte';
	import RecordCell from '$lib/components/RecordCell.svelte';
	import StatusBadge from '$lib/components/StatusBadge.svelte';
	import { administration } from '$lib/composition/context';
	import { permissionLabel } from '$lib/config/permission-labels';
	import { design } from '$lib/design';
	import { t, timestamp } from '$lib/ui.svelte';
	import { createUsersState } from './state.svelte';

	const state = createUsersState(administration());
</script>

<header class="flex flex-wrap items-center justify-between gap-3">
	<div data-theme="edaya-title"><h1 class={design.title}>{t('Operators', 'Opérateurs')}</h1></div>
	{#if can(state.admission.me, 'PLATFORM_USER_READ') && can(state.admission.me, 'PLATFORM_USER_MANAGE')}<button
		class={design.primary}
		onclick={() => state.edit()}
	>
		{t('Add operator', 'Ajouter un opérateur')}
	</button>{/if}
</header>
{#if !can(state.admission.me, 'PLATFORM_USER_READ')}<p role="status" class={design.notice}>
	{t(
		'You do not have permission to view operators.',
		'Vous n’avez pas l’autorisation de consulter les opérateurs.',
	)}
</p>
{:else}
	<FilterBar>
		<label class="grid min-w-0 flex-1 basis-52 gap-1">
			{t('Search by email', 'Rechercher par courriel')}
			<input data-theme="edaya-field" class={[design.input, 'w-full']} name="q" value={state.search} type="search" />
		</label>
		<button class={design.primary}>{t('Search', 'Rechercher')}</button>
		<button class={design.secondary} type="button" onclick={() => state.revision++}>
			{t('Refresh', 'Actualiser')}
		</button>
	</FilterBar>
	{#if state.loading}<p role="status" class={design.notice}>
		{t('Loading operators…', 'Chargement des opérateurs…')}
	</p>
	{:else if state.error}<p role="alert" data-theme="edaya-feedback" class={design.error}>{state.error}</p>
		<button class={design.secondary} onclick={() => state.revision++}>
			{t('Retry', 'Réessayer')}
		</button>
	{:else if !state.filtered.length}<p role="status" class={design.notice}>
		{t('No operators match your search.', 'Aucun opérateur ne correspond à votre recherche.')}
	</p>
	{:else}<div
		data-theme="edaya-surface" class={design.collection}
		role="region"
		aria-label={t('Operators table', 'Tableau des opérateurs')}
	>
		<table class={design.table}>
			<thead class="sr-only @2xl:not-sr-only">
				<tr>
					<th class={design.column}>{t('Email', 'Courriel')}</th>
					<th class={design.column}>{t('Status', 'État')}</th>
					<th class={design.column}>{t('Permissions', 'Autorisations')}</th>
					<th class={design.column}>{t('Details', 'Détails')}</th>
				</tr>
			</thead>
			<tbody class="block @2xl:table-row-group">
				{#each state.filtered as row (row.id)}<tr class={design.row}>
					<RecordCell label={t('Email', 'Courriel')}>{row.email}</RecordCell><RecordCell
						label={t('Status', 'État')}
					>
						<StatusBadge
							status={row.isActive ? 'active' : 'inactive'}
							label={row.isActive ? t('Active', 'Actif') : t('Inactive', 'Inactif')}
						/>
					</RecordCell><RecordCell label={t('Permissions', 'Autorisations')}>
						{row.permissions.length}
					</RecordCell><RecordCell label={t('Details', 'Détails')} actions>
						<button
							class={design.secondary}
							onclick={() => state.select(row.id)}
							aria-label={`${t('View', 'Consulter')} ${row.email}`}
						>
							{t('View', 'Consulter')}
						</button>
						{#if can(state.admission.me, 'PLATFORM_USER_MANAGE') && row.id !== state.admission.me?.actorId}<button
							class={design.secondary}
							onclick={() => state.edit(row)}
						>
							{t('Edit access', 'Modifier l’accès')}
						</button>{/if}
					</RecordCell>
				</tr>{/each}
			</tbody>
		</table>
	</div>{/if}
	{#if state.selected}<DetailDialog title={state.selected.email} onclose={() => state.select()}>
		<dl class={design.facts}>
			<dt class={design.recordLabel}>{t('Status', 'État')}</dt>
			<dd class="min-w-0">{state.selected.isActive ? t('Active', 'Actif') : t('Inactive', 'Inactif')}</dd>
			<dt class={design.recordLabel}>{t('Created', 'Création')}</dt>
			<dd class="min-w-0">{timestamp(state.selected.createdAt)}</dd>
			<dt class={design.recordLabel}>
				{t('Last updated', 'Dernière modification')}
			</dt>
			<dd class="min-w-0">{timestamp(state.selected.updatedAt)}</dd>
		</dl>
		<h2 class={design.title}>{t('Permissions', 'Autorisations')}</h2>
		<ul class="list">
			{#each state.selected.permissions as permission (permission)}<li
				class="list-row flex flex-wrap gap-2 py-2"
			>
				{permissionLabel(permission)}
			</li>{/each}
		</ul>
	</DetailDialog>{/if}
	{#if !state.loading && !state.error && page.url.searchParams.has('operator') && !state.selected}<p
		role="status"
		class={design.notice}
	>
		{t('This operator is no longer available.', 'Cet opérateur n’est plus disponible.')}
	</p>{/if}
{/if}

{#if state.editing && can(state.admission.me, 'PLATFORM_USER_MANAGE')}<MutationDialog
	title={t('Operator access', 'Accès opérateur')}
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
		<label class="flex min-w-0 flex-col gap-1">
			{t('Verified account email', 'Courriel du compte vérifié')}
			<input
				data-theme="edaya-field" class={[design.input, 'w-full']}
				type="email"
				required
				readonly={!!state.draft.id}
				bind:value={state.draft.email}
			/>
		</label>
		<small class="block">
			{t(
				'An existing account is required. You can grant only your own permissions.',
				'Un compte existant est requis. Vous pouvez déléguer uniquement vos propres autorisations.',
			)}
		</small>
		<fieldset class={design.fieldset}>
			<legend class={design.legend}>{t('Permissions', 'Autorisations')}</legend>
			{#each state.admission.me?.permissions ?? [] as permission (permission)}<label
				class={design.check}
			>
				<input
					class={design.checkbox}
					type="checkbox"
					value={permission}
					bind:group={state.draft.permissions}
				/>
				{permissionLabel(permission)}
			</label>{/each}
		</fieldset>
		{#if state.draft.id}<label class={design.check}>
			<input
				class={design.checkbox}
				type="checkbox"
				bind:checked={state.draft.active}
			/>
			{t('Active operator', 'Opérateur actif')}
		</label>
			<label class="flex min-w-0 flex-col gap-1">
				{t('Reason', 'Motif')}
				<textarea
					data-theme="edaya-field" class={design.textarea}
					required
					minlength="3"
					maxlength="1000"
					bind:value={state.draft.reason}></textarea>
			</label>{/if}
		<button
			class={design.primary}
			disabled={state.mutation.saving || !state.draft.permissions.length}
		>
			{t('Save access', 'Enregistrer l’accès')}
		</button>
	</form>
</MutationDialog>{/if}
