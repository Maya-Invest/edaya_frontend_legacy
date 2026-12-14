<script lang="ts">
	import type { PlatformMe } from '$lib/auth/platform-session';
	import type { createOverviewState } from './state.svelte';
	import { resolve } from '$app/paths';
	import { can } from '$lib/auth/platform-session';
	import RecordCell from '$lib/components/RecordCell.svelte';
	import { administration } from '$lib/composition/context';
	import { chart, design } from '$lib/design';
	import { t } from '$lib/ui.svelte';
	import { operationalInsights } from './state.svelte';

	const { me, refresh, current }: { me: PlatformMe; refresh: () => void; current: ReturnType<typeof createOverviewState>['current'] } = $props();
	const state = operationalInsights(administration());
	const trend = $derived(state.trend.data);
	const counts = $derived(current.data);
	const deliveries = $derived(can(me, 'PLATFORM_NOTIFICATION_LOG_READ'));
	const jobs = $derived(can(me, 'PLATFORM_OPERATIONS_READ'));
	const support = $derived(can(me, 'PLATFORM_SUPPORT_READ'));
	const schools = $derived(can(me, 'PLATFORM_SCHOOL_READ'));
	const now = $derived(t('Current', 'Actuellement'));
	const period = $derived(t(`Last ${state.days} days`, `${state.days} derniers jours`));
	const series = $derived([
		{
			key: 'total',
			label: t('All deliveries', 'Tous les envois'),
			...chart.total,
		},
		{ key: 'failed', label: t('Failed', 'Échecs'), ...chart.failed },
		{ key: 'uncertain', label: t('Uncertain', 'Incertains'), ...chart.uncertain },
	] as const);
	const peak = $derived(Math.max(1, ...(trend?.daily.map(d => d.total) ?? [])));
	function total(key: 'total' | 'failed' | 'uncertain' | 'summaryOnly') {
		if (
			(key === 'failed' || key === 'uncertain')
			&& trend?.daily.some(day => day.total > 0)
			&& trend.daily.every(day => day.total === day.summaryOnly)
		) {
			return undefined;
		}
		return trend?.daily.reduce((sum, day) => sum + day[key], 0);
	}
	function link(outcome: string) {
		return `${resolve('/operations')}?tab=notifications&outcome=${outcome}${trend ? `&from=${trend.from.slice(0, 10)}&to=${trend.to.slice(0, 10)}&until=${encodeURIComponent(trend.to)}` : ''}`;
	}
	function date(iso: string) {
		return new Date(iso).toLocaleDateString(t('en', 'fr'), {
			timeZone: 'UTC',
			month: 'short',
			day: 'numeric',
		});
	}
</script>

{#snippet metric(label: string, count: number | null | undefined, href: string, when: string, tone: string)}
	<a data-theme="edaya-surface" class={[design.card, 'min-w-0']} {href}>
		<div class={design.statistic}>
			<span class="whitespace-normal">{label}</span>
			<strong class={design.value}>{count == null ? '—' : count.toLocaleString(t('en', 'fr'))}</strong>
			<div class="flex items-center justify-between gap-1">
				<small class="block">{when}</small>
				<span class={[design.indicator, tone]} aria-hidden="true">↗</span>
			</div>
		</div>
	</a>
{/snippet}
{#if deliveries || jobs || support || schools}
	<section class="grid min-w-0 gap-4">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<h2 class={design.title}>{t('Needs attention', 'À surveiller')}</h2>
			<div class="flex flex-wrap items-center gap-2">
				{#if deliveries}<select
					data-theme="edaya-field" class={[design.select, 'w-auto']}
					aria-label={t('Delivery period', 'Période des envois')}
					bind:value={state.days}
				>
					<option value={7}>{t('Last 7 days', '7 derniers jours')}</option>
					<option value={30}>{t('Last 30 days', '30 derniers jours')}</option>
				</select>{/if}
				<button
					class={design.secondary}
					onclick={() => {
						current.refresh();
						state.trend.refresh();
						refresh();
					}}
				>
					{t('Refresh', 'Actualiser')}
				</button>
			</div>
		</div>
		<div class="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))]">
			{#if deliveries}
				{@render metric(
					t('Failed deliveries', 'Envois en échec'),
					total('failed'),
					link('failed'),
					period,
					design.errorBadge,
				)}
				{@render metric(
					t('Uncertain deliveries', 'Envois incertains'),
					total('uncertain'),
					link('uncertain'),
					period,
					design.warningBadge,
				)}
			{/if}
			{#if jobs}{@render metric(
				t('Retryable jobs', 'Tâches à relancer'),
				counts?.jobs,
				`${resolve('/operations')}?tab=jobs&retryable=true`,
				now,
				design.infoBadge,
			)}{/if}
			{#if support}{@render metric(
				t('Unresolved cases', 'Dossiers non résolus'),
				counts?.support,
				`${resolve('/support')}?unresolved=true`,
				now,
				design.primaryBadge,
			)}{/if}
			{#if schools}{@render metric(
				t('Suspended schools', 'Écoles suspendues'),
				counts?.schools,
				`${resolve('/tenants')}?access=suspended`,
				now,
				design.neutralBadge,
			)}{/if}
		</div>
		{#if current.error}<p role="alert" data-theme="edaya-feedback" class={design.error}>
			{current.error}
		</p>{/if}
		{#if deliveries}
			<section data-theme="edaya-surface" class={design.panel}>
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h2 class={design.title}>{t('Notification deliveries', 'Envois de notifications')}</h2>
					<small class="block">{period} · UTC</small>
				</div>
				{#if state.trend.error}<p role="alert" data-theme="edaya-feedback" class={design.error}>{state.trend.error}</p>
				{:else if !trend}<p role="status" class={design.notice}>
					{t('Loading deliveries…', 'Chargement des envois…')}
				</p>
				{:else if !total('total')}<p>
					{t('No deliveries recorded in this period.', 'Aucun envoi enregistré sur cette période.')}
				</p>
				{:else}
					<div class="flex flex-wrap gap-x-5 gap-y-2">
						{#each series as line (line.key)}<span class="inline-flex items-center gap-2">
							<svg width="28" height="8" aria-hidden="true">
								<path d="M0 4 H28" stroke={line.color} stroke-width="3" stroke-dasharray={line.dash} />
							</svg>
							{line.label}
							<b>{total(line.key)?.toLocaleString(t('en', 'fr')) ?? '—'}</b>
						</span>{/each}
					</div>
					<div class="grid grid-cols-[auto_minmax(0,1fr)] gap-2" aria-hidden="true">
						<div class="flex flex-col justify-between">
							<small class="block">{peak}</small>
							<small class="block">0</small>
						</div>
						<svg class="h-40 w-full" viewBox="0 0 700 145" preserveAspectRatio="none">
							{#each [5, 50, 95, 140] as y (y)}<path
								d={`M0 ${y} H700`}
								stroke={chart.grid}
							/>{/each}
							{#each series.filter(line => total(line.key) !== undefined) as line (line.key)}
								<path
									d={trend.daily
										.map((day, i, days) => {
											const previous = days[i - 1];
											if (line.key !== 'total' && day.total > 0 && day.total === day.summaryOnly)
												return '';
											const move
												= !previous
													|| (line.key !== 'total'
														&& previous.total > 0
														&& previous.total === previous.summaryOnly);
											return `${move ? 'M' : 'L'}${(i * 700) / Math.max(1, days.length - 1)} ${140 - (day[line.key] * 135) / peak}`;
										})
										.join(' ')}
									fill="none"
									vector-effect="non-scaling-stroke"
									stroke={line.color}
									stroke-width="2.5"
									stroke-dasharray={line.dash}
								/>
							{/each}
						</svg>
						<div class="col-start-2 flex justify-between">
							<small class="block">{date(trend.from)}</small>
							<small class="block">{date(trend.to)}</small>
						</div>
					</div>
					<small class="block">
						{t(
							'Counted by creation date. One delivery can have different outcomes across channels. Provider acceptance does not confirm delivery.',
							'Par date de création. Les résultats d’un envoi peuvent varier selon le canal. L’acceptation par le prestataire ne confirme pas la livraison.',
						)}
					</small>
					{#if total('summaryOnly')}<p>
						{t(
							'Deliveries excluded from outcome counts because channel history is missing',
							'Envois exclus des résultats faute d’historique de canal',
						)} · {total('summaryOnly')}
					</p>{/if}
					<details>
						<summary class={design.link}>{t('Daily figures', 'Chiffres par jour')}</summary>
						<div data-theme="edaya-surface" class={design.collection}>
							<table class={design.table}>
								<thead class="sr-only @2xl:not-sr-only">
									<tr>
										<th class={design.column}>Date</th>
										{#each series as line (line.key)}<th class={design.column}>{line.label}</th>{/each}
									</tr>
								</thead>
								<tbody class="block @2xl:table-row-group">
									{#each trend.daily as day (day.date)}<tr class={design.row}>
										<RecordCell label="Date">
											{date(day.date)}
										</RecordCell>{#each series as line (line.key)}<RecordCell label={line.label}>
											{line.key !== 'total' && day.total > 0 && day.summaryOnly === day.total
												? '—'
												: day[line.key]}
										</RecordCell>{/each}
									</tr>{/each}
								</tbody>
							</table>
						</div>
					</details>
				{/if}
			</section>
		{/if}
	</section>
{/if}
