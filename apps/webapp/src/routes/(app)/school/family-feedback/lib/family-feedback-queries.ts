import type { PageQueryRequest } from '$lib/queries/page-status';
import type { FamilyFeedbackPageState } from '../family-feedback-page.svelte';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { ApiError } from '@maya-invest/edaya-api-client';

export function querySchoolFamilyFeedbackPage(state: FamilyFeedbackPageState, shellReady: () => boolean) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		waitForShell: !shellReady(),
		empty: () => ({}),
		load: async (signal) => {
			state.hydrateFiltersFromUrl();
			await state.refreshSlice(signal);
			return {};
		},
		hasItems: listPageHasItems,
		errorMessage: 'Unable to load family feedback campaigns.',
	}, request);
}

export async function ensureFamilyFeedbackDrawerSelection(
	state: FamilyFeedbackPageState,
	campaignId: string,
	signal?: AbortSignal,
): Promise<boolean> {
	if (state.findCampaign(campaignId)) {
		return true;
	}
	const scope = state.optionScope;
	const generation = state.detailGeneration;
	let campaign;
	try {
		campaign = await state.readCampaign(campaignId, signal);
	}
	catch (error) {
		if (error instanceof ApiError && error.status === 404) {
			return false;
		}
		throw error;
	}
	signal?.throwIfAborted();
	if (!campaign)
		return false;
	if (state.selectedId === campaignId && scope === state.optionScope && generation === state.detailGeneration)
		state.appendCampaign(campaign);
	return true;
}
