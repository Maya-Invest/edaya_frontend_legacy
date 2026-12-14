import type { fetchGradeSubjectOptions } from '$lib/api/subjects-data';
import type { BoundOperation } from '$lib/application/school-operations';

export interface ScopeBuilderDataPort {
	fetchGradeSubjectOptions: BoundOperation<typeof fetchGradeSubjectOptions>;
}
