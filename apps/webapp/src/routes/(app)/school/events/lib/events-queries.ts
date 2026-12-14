import type { EventsPageState } from '../events-page.svelte';
import type { PageQueryRequest } from './events-page-status';
import { listPageHasItems, resolveEventsPageLoad } from './events-page-status';

export function querySchoolEventsPage(state: EventsPageState) {
	return (url: URL, request?: PageQueryRequest) => resolveEventsPageLoad(url, {
		empty: () => ({}),
		load: async (signal) => {
			await state.refreshSlice(signal);
			return {};
		},
		hasItems: listPageHasItems,
		errorMessage: 'Unable to load events.',
	}, request);
}
