import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { DisciplinePageState } from '../discipline-page.svelte';
import { academicContext } from '$lib/academic/context.svelte';
import { loadDisciplineCatalogData } from '$lib/api/discipline-catalog-data';
import { authSession } from '$lib/auth/session.svelte';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { emptyDisciplineSlice } from './discipline-helpers';

function resolveSchoolId(): string | null {
	return authSession.schoolId ?? academicContext.schools[0]?.id ?? null;
}

export async function loadDisciplineSlice(currentClient: typeof getBrowserSchoolClient) {
	const schoolId = resolveSchoolId();
	if (!schoolId) {
		return emptyDisciplineSlice();
	}
	const data = await loadDisciplineCatalogData(currentClient(), schoolId);
	return { actions: data.actions };
}

export function queryDisciplineListPage(currentClient: typeof getBrowserSchoolClient, state: DisciplinePageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyDisciplineSlice(),
		load: async (signal) => {
			const data = await loadDisciplineSlice(currentClient);
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: listPageHasItems,
		errorMessage: 'Unable to load the disciplinary catalog.',
	}, request);
}
