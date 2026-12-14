<script lang="ts">
	import { page } from '$app/state';
	import DetailDialog from '$lib/components/DetailDialog.svelte';
	import FilterBar from '$lib/components/FilterBar.svelte';
	import ListStatus from '$lib/components/ListStatus.svelte';
	import RecordCell from '$lib/components/RecordCell.svelte';
	import SchoolPicker from '$lib/components/SchoolPicker.svelte';
	import StatusBadge from '$lib/components/StatusBadge.svelte';
	import { administration } from '$lib/composition/context';
	import { design } from '$lib/design';
	import { t, timestamp } from '$lib/ui.svelte';
	import { createActivityState } from './state.svelte';

	const state = createActivityState(administration());
</script>

<div data-theme="edaya-title"><h1 class={design.title}>{t('Admin Activity', 'Activité administrative')}</h1></div>
<p>
	{t(
		'Audited administrative actions, filtered in UTC. Sensitive payloads and credentials are excluded.',
		'Actions administratives auditées, filtrées en UTC. Les données sensibles et les identifiants secrets sont exclus.',
	)}
</p>
{#if state.allowed}<FilterBar fields={['schoolId', 'actorId', 'action', 'outcome', 'from', 'to']}>
	{#key page.url.search}<div class="min-w-0 flex-1 basis-60">
		<SchoolPicker value={page.url.searchParams.get('schoolId') ?? ''} />
	</div>{/key}{#each [['actorId', t('Actor ID', 'Identifiant de l’acteur')], ['action', t('Action', 'Action')]] as [key, label] (key)}<label
		class="grid min-w-0 flex-1 basis-52 gap-1"
	>
		{label}
		<input data-theme="edaya-field" class={[design.input, 'w-full']} name={key} value={page.url.searchParams.get(key) ?? ''} />
	</label>{/each}
	<label class="grid min-w-0 flex-1 basis-52 gap-1">
		{t('Outcome', 'Résultat')}
		<select data-theme="edaya-field" class={[design.select, 'w-full']} name="outcome" value={page.url.searchParams.get('outcome') ?? ''}>
			<option value="">{t('All', 'Tous')}</option>
			<option value="succeeded">{t('Succeeded', 'Réussi')}</option>
			<option value="denied">{t('Denied', 'Refusé')}</option>
			<option value="failed">{t('Failed', 'Échoué')}</option>
		</select>
	</label>
	<label class="grid min-w-0 flex-1 basis-52 gap-1">
		{t('From (UTC)', 'Du (UTC)')}
		<input
			data-theme="edaya-field" class={[design.input, 'w-full']}
			type="date"
			name="from"
			value={page.url.searchParams.get('from') ?? ''}
		/>
	</label>
	<label class="grid min-w-0 flex-1 basis-52 gap-1">
		{t('Through (UTC)', 'Au (UTC)')}
		<input
			data-theme="edaya-field" class={[design.input, 'w-full']}
			type="date"
			name="to"
			value={page.url.searchParams.get('to') ?? ''}
		/>
	</label>
	<button class={design.primary}>{t('Filter', 'Filtrer')}</button>
	<a href="/activity" class={design.quiet}>{t('Clear all', 'Tout effacer')}</a>
</FilterBar>{/if}
<ListStatus
	allowed={state.allowed}
	loading={state.loading}
	error={state.error}
	empty={!state.rows.length}
	retry={state.refresh}
/>{#if state.allowed && !state.loading && !state.error && (state.rows.length || state.offset)}<div data-theme="edaya-surface" class={design.collection}>
	<table class={design.table}>
		<thead class="sr-only @2xl:not-sr-only">
			<tr>
				<th class={design.column}>{t('Date', 'Date')}</th>
				<th class={design.column}>{t('Actor', 'Acteur')}</th>
				<th class={design.column}>{t('Action', 'Action')}</th>
				<th class={design.column}>{t('Outcome', 'Résultat')}</th>
				<th class={design.column}>{t('Details', 'Détails')}</th>
			</tr>
		</thead>
		<tbody class="block @2xl:table-row-group">
			{#each state.rows as row (row.id)}<tr class={design.row}>
				<RecordCell label={t('Date', 'Date')}>{timestamp(row.createdAt)}</RecordCell><RecordCell
					label={t('Actor', 'Acteur')}
				>
					{row.actorId}
				</RecordCell><RecordCell label={t('Action', 'Action')}>{row.action}</RecordCell><RecordCell
					label={t('Outcome', 'Résultat')}
				>
					<StatusBadge status={row.outcome} />
				</RecordCell><RecordCell label={t('Details', 'Détails')} actions>
					<button class={design.secondary} onclick={() => state.select(row.id)}>
						{t('View', 'Consulter')}
					</button>
				</RecordCell>
			</tr>{/each}
		</tbody>
	</table>
</div>
	<div class="flex flex-wrap justify-end gap-2">
		<button
			class={design.secondary}
			disabled={!state.offset}
			onclick={() => state.paginate(-1)}
		>
			{t('Previous', 'Précédent')}
		</button>
		<button
			class={design.secondary}
			disabled={state.rows.length < 25}
			onclick={() => state.paginate(1)}
		>
			{t('Next', 'Suivant')}
		</button>
	</div>{/if}
{#if state.selected}<DetailDialog title={state.selected.action} onclose={() => state.select()}>
	<dl class={design.facts}>
		<dt class={design.recordLabel}>{t('School', 'École')}</dt>
		<dd class="min-w-0">{state.selected.schoolId ?? t('Platform', 'Plateforme')}</dd>
		<dt class={design.recordLabel}>{t('Resource', 'Ressource')}</dt>
		<dd class="min-w-0">{state.selected.resourceType} · {state.selected.resourceId}</dd>
		<dt class={design.recordLabel}>{t('Reason', 'Motif')}</dt>
		<dd class="min-w-0">{state.selected.reason ?? '—'}</dd>
		<dt class={design.recordLabel}>{t('Date', 'Date')}</dt>
		<dd class="min-w-0">{timestamp(state.selected.createdAt)}</dd>
	</dl>
</DetailDialog>{/if}
