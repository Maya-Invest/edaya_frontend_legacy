import type { PageQueryRequest } from '$lib/queries/page-status';
import type { GradeScalesPageState } from '../grade-scales-page.svelte';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { emptyGradeScalesSlice } from './grade-scales-helpers';

export function queryGradeScalesListPage(state: GradeScalesPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyGradeScalesSlice(),
		load: async (signal) => {
			const data = await state.load();
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: listPageHasItems,
		errorMessage: 'Unable to load grade scales.',
	}, request);
}
