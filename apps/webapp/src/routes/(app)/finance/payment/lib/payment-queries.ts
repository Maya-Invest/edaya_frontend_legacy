import type { PageQueryRequest } from '$lib/queries/page-status';
import type { PaymentPageState } from '../payment-page.svelte';

import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { emptyPaymentSlice } from './payment-helpers';

export function queryPaymentListPage(state: PaymentPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyPaymentSlice(),
		load: async (signal) => {
			const data = await state.loadList(url, signal);
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: listPageHasItems,
	}, request);
}
