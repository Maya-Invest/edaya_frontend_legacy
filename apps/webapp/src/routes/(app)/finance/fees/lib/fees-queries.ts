import type { PageQueryRequest } from '$lib/queries/page-status';
import type { FeesPageState } from '../fees-page.svelte';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { emptyFeesSlice } from './fees-helpers';

export function queryFeesListPage(state: FeesPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyFeesSlice(),
		load: async (signal) => {
			const data = await state.loadList(url, signal);
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: listPageHasItems,
	}, request);
}
