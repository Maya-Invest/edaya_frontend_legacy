import type { AnnouncementsPageState } from '../announcements-page.svelte';
import type { PageQueryRequest } from './announcement-page-status';
import { listPageHasItems, resolveAnnouncementPageLoad } from './announcement-page-status';

export function querySchoolAnnouncementsPage(state: AnnouncementsPageState) {
	return (url: URL, request?: PageQueryRequest) => resolveAnnouncementPageLoad(url, {
		empty: () => ({}),
		load: async (signal) => {
			state.hydrateFiltersFromUrl();
			await state.refreshSlice(signal);
			return {};
		},
		hasItems: listPageHasItems,
		errorMessage: 'Unable to load announcements.',
	}, request);
}

export async function ensureAnnouncementDrawerSelection(
	state: AnnouncementsPageState,
	announcementId: string,
): Promise<boolean> {
	return state.findAnnouncement(announcementId) !== undefined;
}
