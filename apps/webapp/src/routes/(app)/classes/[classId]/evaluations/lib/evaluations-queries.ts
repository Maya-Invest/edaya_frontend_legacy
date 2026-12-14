import type { PageQueryRequest } from '$lib/queries/page-status';
import type { AssessmentDirectory } from '../application/directory';
import type { EvaluationsPageSlice } from './evaluation-helpers';
import { resolvePageLoad } from '$lib/queries/page-status';
import { emptyEvaluationsSlice } from './evaluation-helpers';

export async function loadEvaluationsSlice(directory: AssessmentDirectory, classId: string): Promise<EvaluationsPageSlice> {
	const periodId = directory.period();
	if (!periodId) {
		return emptyEvaluationsSlice(classId);
	}
	const { evaluations, subjects } = await directory.list(classId, periodId);
	return {
		classId,
		evaluations,
		assessmentResults: [],
		subjects,
		students: [],
	};
}

export function queryEvaluationsListPage(directory: AssessmentDirectory, classId: string) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyEvaluationsSlice(classId),
		load: () => loadEvaluationsSlice(directory, classId),
		hasItems: () => true,
	}, request);
}
