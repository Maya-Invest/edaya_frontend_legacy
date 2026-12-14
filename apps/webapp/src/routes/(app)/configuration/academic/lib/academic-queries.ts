import type { PageQueryRequest } from '$lib/queries/page-status';
import type { AcademicPageState } from '../academic-page.svelte';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { emptyAcademicSlice } from './academic-helpers';

export function queryAcademicListPage(state: AcademicPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyAcademicSlice(),
		load: async (signal) => {
			const data = await state.load();
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: listPageHasItems,
	}, request);
}
