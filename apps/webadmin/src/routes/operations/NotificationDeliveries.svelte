<script lang="ts">
	import { can } from '$lib/auth/platform-session';
	import DetailDialog from '$lib/components/DetailDialog.svelte';
	import RecordCell from '$lib/components/RecordCell.svelte';
	import StatusBadge from '$lib/components/StatusBadge.svelte';
	import { administration } from '$lib/composition/context';
	import { statusLabel } from '$lib/config/status-labels';
	import { design } from '$lib/design';
	import { t, timestamp } from '$lib/ui.svelte';
	import ActivityFilters from './ActivityFilters.svelte';
	import { createOperationsState } from './state.svelte';

	const state = createOperationsState(administration());
</script>

<p>
	{t(
		'Notification delivery history. Recipient contacts remain masked; inspections are audited.',
		'Historique des envois. Les coordonnées restent masquées ; les consultations sont auditées.',
	)}
</p>
{#if !can(state.admission.me, 'PLATFORM_NOTIFICATION_LOG_READ')}<p role="status" class={design.notice}>
	{t('You do not have access to delivery diagnostics.', 'Vous n’avez pas accès au diagnostic des envois.')}
</p>
{:else}
	<ActivityFilters tab="notifications" refresh={() => state.revision++} />
	{#if state.loading}<p role="status" class={design.notice}>
		{t('Loading deliveries…', 'Chargement des envois…')}
	</p>{:else if state.error}<p role="alert" data-theme="edaya-feedback" class={design.error}>{state.error}</p>
		<button class={design.secondary} onclick={() => state.revision++}>
			{t('Retry', 'Réessayer')}
		</button>{:else if !state.result?.items.length}<p role="status" class={design.notice}>
		{t('No deliveries found.', 'Aucun envoi trouvé.')}
	</p>{:else}
		<div
			data-theme="edaya-surface" class={design.collection}
			role="region"
			aria-label={t('Notification deliveries', 'Envois de notifications')}
		>
			<table class={design.table}>
				<thead class="sr-only @2xl:not-sr-only">
					<tr>
						<th class={design.column}>{t('Notification', 'Notification')}</th>
						<th class={design.column}>{t('School', 'École')}</th>
						<th class={design.column}>{t('Status', 'État')}</th>
						<th class={design.column}>{t('Channels', 'Canaux')}</th>
						<th class={design.column}>{t('Details', 'Détails')}</th>
					</tr>
				</thead>
				<tbody class="block @2xl:table-row-group">
					{#each state.result.items as row (row.id)}<tr class={design.row}>
						<RecordCell label={t('Notification', 'Notification')}>
							{row.title}
							<small class="block">{timestamp(row.createdAt)}</small>
						</RecordCell><RecordCell label={t('School', 'École')}>{row.schoolId}</RecordCell><RecordCell
							label={t('Status', 'État')}
						>
							<StatusBadge status={row.status} />
						</RecordCell><RecordCell label={t('Channels', 'Canaux')}>
							{row.channels
								.map(channel => `${statusLabel(channel.channel)} · ${statusLabel(channel.confirmation)}`)
								.join(', ') || '—'}
						</RecordCell><RecordCell label={t('Details', 'Détails')} actions>
							<button
								class={design.primary}
								onclick={() => state.navigate('delivery', row.id)}
							>
								{t('Inspect', 'Consulter')}
							</button>
						</RecordCell>
					</tr>{/each}
				</tbody>
			</table>
		</div>
	{/if}
	<div class="flex flex-wrap items-center gap-2">
		<button
			class={design.secondary}
			disabled={state.loading || state.offset === 0}
			onclick={() => state.navigate('offset', String(Math.max(0, state.offset - 25)))}
		>
			{t('Previous', 'Précédent')}
		</button>
		<button
			class={design.secondary}
			disabled={state.loading || state.result?.nextOffset === undefined}
			onclick={() => state.navigate('offset', String(state.result!.nextOffset))}
		>
			{t('Next', 'Suivant')}
		</button>
	</div>
	{#if state.deliveryId}<DetailDialog
		title={state.detail?.delivery.title ?? t('Delivery details', 'Détails de l’envoi')}
		onclose={() => state.navigate('delivery')}
	>
		{#if state.detailError}<p role="alert" data-theme="edaya-feedback" class={design.error}>{state.detailError}</p>
			<button class={design.secondary} onclick={() => state.revision++}>
				{t('Retry', 'Réessayer')}
			</button>{:else if !state.detail}<p role="status" class={design.notice}>
			{t('Loading…', 'Chargement…')}
		</p>{:else}
			<p>{statusLabel(state.detail.delivery.status)} · {state.detail.delivery.schoolId}</p>
			{#if state.detail.notice}<p>{state.detail.notice}</p>{/if}
			{#each state.detail.channels as channel, position (position)}<section
				data-theme="edaya-surface" class={design.panel}
			>
				<h3 class={design.title}>
					{statusLabel(channel.channel)} · {statusLabel(channel.confirmation)}
				</h3>
				<p>{channel.destination ?? '—'}</p>
				{#if channel.failureCode}<p>
					{channel.failureCode}
				</p>{/if}{#each channel.attempts as attempt, index (index)}<p>
					{timestamp(attempt.createdAt)} · {statusLabel(attempt.status)}{#if attempt.uncertain}
						· {t('Unconfirmed', 'Non confirmé')}{/if}
				</p>{/each}
			</section>{/each}
		{/if}
	</DetailDialog>{/if}
{/if}
