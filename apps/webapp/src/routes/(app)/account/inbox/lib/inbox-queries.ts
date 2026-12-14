import type { PageQueryRequest } from '$lib/queries/page-status';
import type { InboxPageState } from '../inbox-page.svelte';
import { resolvePageLoad } from '$lib/queries/page-status';
import { emptyInboxSlice } from './inbox-helpers';

export function queryInboxListPage(state: InboxPageState) {
	return async (url: URL, request?: PageQueryRequest) => {
		const current = state.beginLoad(url);
		const result = await resolvePageLoad(url, {
			empty: emptyInboxSlice,
			load: async (signal) => {
				const data = await state.loadSlice(url);
				signal.throwIfAborted();
				if (!current())
					throw new DOMException('Inbox profile changed', 'AbortError');
				state.applySlice(data);
				return data;
			},
			hasItems: data => Boolean(data.subjectId),
		}, request);
		return result;
	};
}
