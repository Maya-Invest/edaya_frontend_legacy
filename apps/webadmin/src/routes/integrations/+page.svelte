<script lang="ts">
	import { page } from '$app/state';
	import { can } from '$lib/auth/platform-session';
	import DetailDialog from '$lib/components/DetailDialog.svelte';
	import FilterBar from '$lib/components/FilterBar.svelte';
	import ListStatus from '$lib/components/ListStatus.svelte';
	import MutationDialog from '$lib/components/MutationDialog.svelte';
	import RecordCell from '$lib/components/RecordCell.svelte';
	import SchoolPicker from '$lib/components/SchoolPicker.svelte';
	import StatusBadge from '$lib/components/StatusBadge.svelte';
	import { administration } from '$lib/composition/context';
	import { design } from '$lib/design';
	import { t, timestamp } from '$lib/ui.svelte';
	import { createIntegrationsState } from './state.svelte';

	const state = createIntegrationsState(administration());
</script>

<header class="flex flex-wrap items-center justify-between gap-3">
	<div data-theme="edaya-title"><h1 class={design.title}>{t('Integrations', 'Intégrations')}</h1></div>
	{#if state.list.allowed}<div class="flex flex-wrap gap-2">
		{#if can(state.list.admission.me, 'S2S_CLIENT_MANAGE')}<button
			class={design.primary}
			type="button"
			onclick={() => state.edit('create')}
		>
			{t('Create integration', 'Créer une intégration')}
		</button>{/if}
	</div>{/if}
</header>
<p>
	{t(
		'School API keys with explicit permissions. Keys appear only once after creation or rotation.',
		'Clés API d’école avec autorisations explicites. Les clés apparaissent une seule fois après création ou rotation.',
	)}
</p>
{#if state.list.allowed}<FilterBar>
	{#key page.url.search}<div class="min-w-0 flex-1 basis-60">
		<SchoolPicker value={page.url.searchParams.get('schoolId') ?? ''} />
	</div>{/key}
	<button class={design.primary}>{t('Filter', 'Filtrer')}</button>
</FilterBar>{/if}
<ListStatus
	allowed={state.list.allowed}
	loading={state.list.loading}
	error={state.list.error}
	empty={!state.list.rows.length}
	retry={state.list.refresh}
/>
{#if state.list.allowed && !state.list.loading && !state.list.error && (state.list.rows.length || state.list.offset)}<div
	data-theme="edaya-surface" class={design.collection}
>
	<table class={design.table}>
		<thead class="sr-only @2xl:not-sr-only">
			<tr>
				<th class={design.column}>{t('Integration', 'Intégration')}</th>
				<th class={design.column}>{t('School', 'École')}</th>
				<th class={design.column}>{t('Status', 'État')}</th>
				<th class={design.column}>{t('Usage', 'Utilisation')}</th>
				<th class={design.column}>{t('Actions', 'Actions')}</th>
			</tr>
		</thead>
		<tbody class="block @2xl:table-row-group">
			{#each state.list.rows as row (row.id)}<tr class={design.row}>
				<RecordCell label={t('Integration', 'Intégration')}>
					{row.clientId}
					<small class="block">{row.keyPrefix}…</small>
				</RecordCell><RecordCell label={t('School', 'École')}>{row.schoolId}</RecordCell><RecordCell
					label={t('Status', 'État')}
				>
					<StatusBadge
						status={row.isActive ? 'active' : 'inactive'}
						label={row.isActive
							? t('Active', 'Active')
							: row.revokedAt
							? t('Revoked', 'Révoquée')
							: t('Expired', 'Expirée')}
					/>
				</RecordCell><RecordCell label={t('Usage', 'Utilisation')}>
					{row.requestCount} · {row.failureCount}
					{t('failures', 'échecs')}
				</RecordCell><RecordCell label={t('Actions', 'Actions')} actions>
					<button
						class={design.secondary}
						onclick={() => state.list.select(row.id)}
					>
						{t('View', 'Consulter')}
					</button>
					{#if can(state.list.admission.me, 'S2S_CLIENT_MANAGE') && !row.revokedAt && !row.sparkManaged}<button
						class={design.secondary}
						onclick={() => state.edit('update', row)}
					>
						{t('Edit', 'Modifier')}
					</button>
						{#if row.isActive}<button
							class={design.secondary}
							onclick={() => state.edit('rotate', row)}
						>
							{t('Rotate key', 'Renouveler la clé')}
						</button>{/if}
						<button
							class={design.danger}
							onclick={() => state.edit('revoke', row)}
						>
							{t('Revoke', 'Révoquer')}
						</button>{/if}
				</RecordCell>
			</tr>{/each}
		</tbody>
	</table>
</div>
	<div class="flex flex-wrap justify-end gap-2">
		<button
			class={design.secondary}
			disabled={!state.list.offset}
			onclick={() => state.list.paginate(-1)}
		>
			{t('Previous', 'Précédent')}
		</button>
		<button
			class={design.secondary}
			disabled={state.list.rows.length < 25}
			onclick={() => state.list.paginate(1)}
		>
			{t('Next', 'Suivant')}
		</button>
	</div>{/if}
{#if state.list.selected}<DetailDialog
	title={state.list.selected.clientId}
	onclose={() => state.list.select()}
>
	<dl class={design.facts}>
		<dt class={design.recordLabel}>{t('School', 'École')}</dt>
		<dd class="min-w-0">{state.list.selected.schoolId}</dd>
		<dt class={design.recordLabel}>{t('Access class', 'Type d’accès')}</dt>
		<dd class="min-w-0">{state.list.selected.accessClass}</dd>
		<dt class={design.recordLabel}>{t('Expires', 'Expiration')}</dt>
		<dd class="min-w-0">{timestamp(state.list.selected.expiresAt, t('No expiry', 'Sans expiration'))}</dd>
		<dt class={design.recordLabel}>{t('Last used', 'Dernière utilisation')}</dt>
		<dd class="min-w-0">{timestamp(state.list.selected.lastUsedAt)}</dd>
		<dt class={design.recordLabel}>{t('Last failure', 'Dernier échec')}</dt>
		<dd class="min-w-0">{timestamp(state.list.selected.lastFailureAt)}</dd>
	</dl>
	<h3 class={design.title}>{t('Allowed actions', 'Actions autorisées')}</h3>
	<ul class="list">
		{#each state.list.selected.actionScopes as action (action)}<li
			class="list-row flex flex-wrap gap-2 py-2"
		>
			{action}
		</li>{/each}
	</ul>
	{#if state.list.selected.sparkManaged}<p>
		{t(
			'Spark provisioning keeps its existing key handoff. Credential changes and policy controls are blocked until the Spark vault handoff and enforcement are qualified.',
			'Le provisionnement Spark conserve sa transmission de clé existante. Les changements de clé et de politique sont bloqués jusqu’à la validation du coffre de clés et de l’application des politiques par Spark.',
		)}
	</p>{/if}
</DetailDialog>{/if}
{#if state.editing && can(state.list.admission.me, 'S2S_CLIENT_MANAGE')}<MutationDialog
	title={t('Integration change', 'Modification d’intégration')}
	saving={state.mutation.saving}
	error={state.mutation.error || state.catalogError}
	onclose={state.close}
>
	<form
		class="grid gap-4 min-w-0"
		onsubmit={(event) => {
			event.preventDefault();
			void state.save();
		}}
	>
		{#if state.editing === 'create' || state.editing === 'update'}{#if state.editing === 'create'}<SchoolPicker
			required
			bind:value={state.draft.schoolId}
		/>
			<label class="flex min-w-0 flex-col gap-1">
				{t('Client name', 'Nom du client')}
				<input
					data-theme="edaya-field" class={[design.input, 'w-full']}
					required
					pattern={'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}'}
					bind:value={state.draft.clientId}
				/>
			</label>{/if}
			<label class="flex min-w-0 flex-col gap-1">
				{t('Access class', 'Type d’accès')}
				<select
					data-theme="edaya-field" class={[design.select, 'w-full']}
					value={state.draft.accessClass}
					onchange={event => state.changeClass(event.currentTarget.value as 'read' | 'write')}
				>
					<option value="read">{t('Read', 'Lecture')}</option>
					<option value="write">{t('Read and write', 'Lecture et écriture')}</option>
				</select>
			</label>
			<label class="flex min-w-0 flex-col gap-1">
				{t('Expiration (optional, local time)', 'Expiration (facultative, heure locale)')}
				<input data-theme="edaya-field" class={[design.input, 'w-full']} type="datetime-local" bind:value={state.draft.expiresAt} />
			</label>
			<fieldset class={design.fieldset}>
				<legend class={design.legend}>{t('Allowed actions', 'Actions autorisées')}</legend>
				{#each state.scopes as entry (entry.permission)}<label class={design.check}>
					<input
						class={design.checkbox}
						type="checkbox"
						value={entry.permission}
						bind:group={state.draft.actionScopes}
					/>
					{entry.permission}
				</label>{/each}
			</fieldset>{:else}<p>
			{state.editing === 'rotate'
				? t(
					'The current key stops working immediately. Update the consuming application with the new key.',
					'La clé actuelle cessera de fonctionner immédiatement. Mettez à jour l’application avec la nouvelle clé.',
				)
				: t(
					'Revocation is permanent. The integration will lose access immediately.',
					'La révocation est définitive. L’intégration perdra immédiatement son accès.',
				)}
		</p>{/if}
		{#if state.editing !== 'create'}<label class="flex min-w-0 flex-col gap-1">
			{t('Reason', 'Motif')}
			<textarea
				data-theme="edaya-field" class={design.textarea}
				required
				minlength="3"
				maxlength="1000"
				bind:value={state.draft.reason}></textarea>
		</label>{/if}
		<button
			class={state.editing === 'revoke' ? design.destructive : design.primary}
			disabled={state.mutation.saving
				|| ((state.editing === 'create' || state.editing === 'update')
					&& (!state.draft.actionScopes.length || !!state.catalogError))}
		>
			{t('Confirm', 'Confirmer')}
		</button>
	</form>
</MutationDialog>{/if}
{#if state.secret}<MutationDialog
	title={t('Save this API key', 'Conservez cette clé API')}
	onclose={state.clearSecret}
>
	<p>
		{t(
			'This key will not be shown again. Store it securely before closing.',
			'Cette clé ne sera plus affichée. Conservez-la en lieu sûr avant de fermer.',
		)}
	</p>
	<code data-sensitive class={[design.warning, 'block break-all select-all']}>
		{state.secret}
	</code>
	<button class={design.primary} onclick={state.clearSecret}>
		{t('I saved the key', 'J’ai conservé la clé')}
	</button>
</MutationDialog>{/if}
