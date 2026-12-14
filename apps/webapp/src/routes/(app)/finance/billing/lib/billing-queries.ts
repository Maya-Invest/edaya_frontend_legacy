import type { PageQueryRequest } from '$lib/queries/page-status';
import type { BillingPageState } from '../billing-page.svelte';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { emptyBillingSlice } from './billing-helpers';

export function queryBillingListPage(state: BillingPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyBillingSlice(),
		load: async (signal) => {
			const data = await state.loadList(url, signal);
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: listPageHasItems,
	}, request);
}
