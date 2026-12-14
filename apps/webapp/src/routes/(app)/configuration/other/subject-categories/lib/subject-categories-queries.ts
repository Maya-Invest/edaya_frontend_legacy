import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { SubjectCategoriesPageState } from '../subject-categories-page.svelte';
import { academicContext } from '$lib/academic/context.svelte';
import { loadSubjectCategories } from '$lib/api/subject-categories-data';
import { authSession } from '$lib/auth/session.svelte';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { emptySubjectCategoriesSlice } from './subject-categories-helpers';

function resolveSchoolId(): string | null {
	return authSession.schoolId ?? academicContext.schools[0]?.id ?? null;
}

export async function loadSubjectCategoriesSlice(currentClient: typeof getBrowserSchoolClient) {
	const schoolId = resolveSchoolId();
	if (!schoolId) {
		return emptySubjectCategoriesSlice();
	}
	const categories = await loadSubjectCategories(currentClient(), schoolId);
	return { categories };
}

export function querySubjectCategoriesListPage(currentClient: typeof getBrowserSchoolClient, state: SubjectCategoriesPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptySubjectCategoriesSlice(),
		load: async (signal) => {
			const data = await loadSubjectCategoriesSlice(currentClient);
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: listPageHasItems,
		errorMessage: 'Unable to load subject categories.',
	}, request);
}
