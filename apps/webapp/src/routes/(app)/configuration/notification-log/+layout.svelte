<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { NotificationDeliveryRow } from './notification-log-page.svelte';
	import { page } from '$app/stores';
	import DataState from '$lib/components/ui/DataState.svelte';
	import PageQuery from '$lib/components/ui/PageQuery.svelte';
	import { detailHref } from '$lib/detail-hrefs';
	import { t } from '$lib/i18n';
	import { detailNavigationSearch } from '$lib/navigation/detail-navigation';
	import { currentRouteSurfaceHref, openDetailDrawer } from '$lib/navigation/route-surface-navigation';
	import { releaseRoutePageQueryOnDestroy } from '$lib/queries/route-page-query-lifecycle.svelte';
	import { onDestroy } from 'svelte';
	import NotificationDeliveriesList from './components/NotificationDeliveriesList.svelte';
	import { composeNotificationLog } from './composition/notification-log';
	import { queryNotificationLogPage } from './lib/notification-log-queries';
	import { NotificationLogPageState, setNotificationLogPageState } from './notification-log-page.svelte';

	const { children: pageChildren }: { children: Snippet } = $props();

	const logPage = new NotificationLogPageState(composeNotificationLog(), () => $page.url);
	setNotificationLogPageState(logPage);
	releaseRoutePageQueryOnDestroy(() => $page.url);
	onDestroy(() => logPage.dispose());

	const query = queryNotificationLogPage(logPage);

	function selectDelivery(row: NotificationDeliveryRow) {
		openDetailDrawer(`${detailHref.configNotificationDelivery(row.id)}${detailNavigationSearch($page.url)}`, currentRouteSurfaceHref($page.url));
	}
</script>

<PageQuery {query} cache={false} cacheKey={url => logPage.listKey(url)} loadingTitle={$t('notificationLog.title')}>
	{#snippet children(data)}
		<DataState
			preserveShell
			status={data.status}
			errorMessage={data.errorMessage}
			emptyTitle={$t('notificationLog.emptyTitle')}
			emptyDescription={$t('notificationLog.emptyDescription')}
		>
			<NotificationDeliveriesList selectedId={logPage.selectedId} onSelect={selectDelivery} />
		</DataState>
	{/snippet}
</PageQuery>

{@render pageChildren()}
