<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/stores';
	import { academicContext } from '$lib/academic/context.svelte';
	import DataState from '$lib/components/ui/DataState.svelte';
	import PageQuery from '$lib/components/ui/PageQuery.svelte';
	import { listRouteCacheKey } from '$lib/detail-route-patterns';
	import { t } from '$lib/i18n';
	import { setDrawerUrlModals } from '$lib/modal/drawer-url-modals.svelte';
	import { readModal } from '$lib/modal/modal-url';
	import { registerVersionInvalidation } from '$lib/navigation/invalidate-on-navigate';
	import { releaseRoutePageQueryOnDestroy } from '$lib/queries/route-page-query-lifecycle.svelte';
	import { onDestroy } from 'svelte';
	import TimetableList from './components/TimetableList.svelte';
	import TimetablePageHydrator from './components/TimetablePageHydrator.svelte';
	import { planningActions } from './composition/lesson';
	import { planningAccess, timetable } from './composition/timetable';
	import { PlanningState, setPlanningState } from './planning-state.svelte';
	import { PLANNING_MODAL_KEYS } from './planning-surface';
	import { PlanningTimetableState, setPlanningTimetableState } from './planning-timetable-state.svelte';
	import {
		TimetablePageState,
		setTimetablePageState,
	} from './timetable-page.svelte';

	const { children: pageChildren }: { children: Snippet } = $props();

	const timetablePage = new TimetablePageState(() => $page.url, () => $page.params.classId ?? '', timetable);
	onDestroy(() => timetablePage.dispose());
	setTimetablePageState(timetablePage);
	const planning = new PlanningState(
		() => $page.url,
		() => $page.params.classId ?? '',
		planningAccess,
	);
	setPlanningState(planning);
	const actions = new PlanningTimetableState(planningActions(() => $page.params.classId ?? ''));
	setPlanningTimetableState(actions);
	onDestroy(() => actions.dispose());
	setDrawerUrlModals(planning.modals);
	registerVersionInvalidation(timetablePage);
	releaseRoutePageQueryOnDestroy(() => $page.url);

	const classId = $derived($page.params.classId ?? '');
	const selectedId = $derived(timetablePage.selectedId);
	const query = $derived(timetablePage.queryListPage(classId));

	$effect(() => {
		const url = $page.url;
		const eventsReady = timetablePage.slice?.classId === classId;
		const events = timetablePage.events;
		const scope = academicContext.scopeGeneration;
		const hydrate = (studentIds: string[]) => planning.hydrateFromUrl(url, {
			eventIds: events.map(event => event.id),
			events,
			validateEventTargets: eventsReady,
			studentIds,
			validateStudentTargets: eventsReady,
		});
		if (readModal(url, PLANNING_MODAL_KEYS) !== 'session-attendance') {
			hydrate([]);
			return;
		}
		if (!eventsReady)
			return;
		const controller = new AbortController();
		void timetablePage.members(classId, controller.signal).then(({ studentIds }) => {
			if (!controller.signal.aborted && scope === academicContext.scopeGeneration)
				hydrate(studentIds);
		}).catch(() => {
			if (!controller.signal.aborted && scope === academicContext.scopeGeneration)
				hydrate([]);
		});
		return () => controller.abort();
	});
</script>

<PageQuery {query} cacheKey={listRouteCacheKey} loadingTitle={$t('tab.timetable')}>
	{#snippet children(data)}
		<TimetablePageHydrator {data} />
		<DataState
			preserveShell
			status={data.status}
			errorMessage={data.errorMessage}
			emptyTitle={$t('tab.timetable')}
			emptyDescription={$t('dataState.emptyDescription')}
		>
			<TimetableList {classId} {selectedId} />
			{@render pageChildren()}
		</DataState>
	{/snippet}
</PageQuery>
