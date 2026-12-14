import type { PageQueryRequest } from '$lib/queries/page-status';
import type { ReportCardsPageState } from '../report-cards-page.svelte';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';

export type { ReportListHeader } from '../application/reports';

export function queryReportCardsListPage(state: ReportCardsPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => ({}),
		waitForShell: !state.shellReady,
		load: async (signal) => {
			await state.refreshList(signal);
			signal.throwIfAborted();
			return {};
		},
		hasItems: listPageHasItems,
	}, request);
}
