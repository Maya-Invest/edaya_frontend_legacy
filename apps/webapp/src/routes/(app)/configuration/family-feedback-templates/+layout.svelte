<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/stores';
	import DataState from '$lib/components/ui/DataState.svelte';
	import PageQuery from '$lib/components/ui/PageQuery.svelte';
	import { listRouteCacheKey } from '$lib/detail-route-patterns';
	import { t } from '$lib/i18n';
	import { readFamilyFeedbackTemplatesListFilters } from '$lib/list/list-url-filters';
	import { registerVersionInvalidation } from '$lib/navigation/invalidate-on-navigate';
	import { releaseRoutePageQueryOnDestroy } from '$lib/queries/route-page-query-lifecycle.svelte';
	import { onDestroy, untrack } from 'svelte';
	import FamilyFeedbackTemplatesList from './components/FamilyFeedbackTemplatesList.svelte';
	import { createTemplates } from './composition/templates';
	import {
		FamilyFeedbackTemplatesPageState,
		setFamilyFeedbackTemplatesPageState,
	} from './family-feedback-templates-page.svelte';

	const { children: pageChildren }: { children: Snippet } = $props();

	const templatesPage = new FamilyFeedbackTemplatesPageState(() => $page.url, createTemplates());
	setFamilyFeedbackTemplatesPageState(templatesPage);
	onDestroy(() => templatesPage.dispose());
	registerVersionInvalidation(templatesPage);
	releaseRoutePageQueryOnDestroy(() => $page.url);

	const query = templatesPage.queryListPage();
	const urlFilters = $derived(readFamilyFeedbackTemplatesListFilters($page.url));

	$effect(() => {
		const incoming = urlFilters;
		untrack(() => templatesPage.filters.hydrate(incoming));
	});
</script>

<PageQuery {query} cacheKey={listRouteCacheKey} loadingTitle={$t('config.familyFeedbackTemplates')}>
	{#snippet children(data)}
		<DataState
			preserveShell
			status={data.status}
			errorMessage={data.errorMessage}
			emptyTitle={$t('config.familyFeedbackTemplates')}
			emptyDescription={$t('dataState.emptyDescription')}
		>
			<FamilyFeedbackTemplatesList />
			{@render pageChildren?.()}
		</DataState>
	{/snippet}
</PageQuery>
