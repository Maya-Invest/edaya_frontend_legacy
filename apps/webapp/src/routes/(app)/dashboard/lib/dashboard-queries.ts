import type { PageQueryRequest } from '$lib/queries/page-status';
import type { DashboardPort } from '../application/dashboard';
import type { DashboardPageState } from '../dashboard-page.svelte';
import { resolvePageLoad } from '$lib/queries/page-status';
import { fetchSchoolOverview } from '../application/dashboard';
import { emptyDashboardSlice } from './dashboard-helpers';

export async function loadDashboardSlice(ports: DashboardPort, signal?: AbortSignal) {
	const overview = await fetchSchoolOverview(ports, signal);

	return { overview };
}

export function queryDashboardListPage(state: Pick<DashboardPageState, 'clear' | 'applySlice'>, ports: DashboardPort) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		waitForShell: 'academic',
		empty: () => emptyDashboardSlice(),
		load: async (signal) => {
			state.clear();
			const data = await loadDashboardSlice(ports, signal);
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: data => data.overview !== null,
	}, request);
}
