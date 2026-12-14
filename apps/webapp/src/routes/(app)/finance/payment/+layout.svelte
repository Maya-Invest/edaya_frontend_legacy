<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/stores';
	import DataState from '$lib/components/ui/DataState.svelte';
	import PageQuery from '$lib/components/ui/PageQuery.svelte';
	import { payments } from '$lib/composition/payment';
	import { listRouteCacheKey } from '$lib/detail-route-patterns';
	import { billingFilters } from '$lib/finance/filters';
	import { t } from '$lib/i18n';
	import { registerVersionInvalidation } from '$lib/navigation/invalidate-on-navigate';
	import { releaseRoutePageQueryOnDestroy } from '$lib/queries/route-page-query-lifecycle.svelte';
	import { onDestroy } from 'svelte';
	import { ledger } from '../composition/finance';
	import PaymentsList from './components/PaymentsList.svelte';
	import {
		PaymentPageState,
		setPaymentPageState,
	} from './payment-page.svelte';

	const { children: pageChildren }: { children: Snippet } = $props();

	const paymentPage = new PaymentPageState(() => $page.url, payments, ledger);
	const financeReadKey = paymentPage.financeReadKey;
	onDestroy(() => paymentPage.dispose());
	setPaymentPageState(paymentPage);
	registerVersionInvalidation(paymentPage);
	releaseRoutePageQueryOnDestroy(() => $page.url);

	const query = paymentPage.queryListPage();
</script>

<PageQuery {query} cacheKey={url => `${listRouteCacheKey(url)}|${JSON.stringify(billingFilters(url))}|${financeReadKey('payment-list')}`} cache={false} loadingTitle={$t('finance.payments')}>
	{#snippet children(data)}
		<DataState
			preserveShell
			status={data.status}
			errorMessage={data.errorMessage}
			emptyTitle={$t('finance.payments')}
			emptyDescription={$t('dataState.emptyDescription')}
		>
			<PaymentsList />
			{@render pageChildren()}
		</DataState>
	{/snippet}
</PageQuery>
