import type { PageQueryRequest } from '$lib/queries/page-status';
import type { ReconciliationPageState } from '../reconciliation-page.svelte';
import { resolvePageLoad } from '$lib/queries/page-status';
import { emptyReconciliationSlice } from './reconciliation-helpers';

export function queryReconciliationPage(state: ReconciliationPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyReconciliationSlice(),
		load: signal => state.refreshSlice(signal),
		hasItems: () => true,
	}, request);
}
