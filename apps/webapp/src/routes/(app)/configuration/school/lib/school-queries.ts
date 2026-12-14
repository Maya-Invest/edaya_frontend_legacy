import type { PageQueryRequest } from '$lib/queries/page-status';
import type { SchoolPageState } from '../school-page.svelte';
import { resolvePageLoad } from '$lib/queries/page-status';
import { emptySchoolSlice } from './school-helpers';

export function querySchoolListPage(state: SchoolPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptySchoolSlice(),
		load: signal => state.refreshSlice(signal),
		hasItems: data => Boolean(data.school),
		errorMessage: 'Unable to load school settings.',
	}, request);
}
