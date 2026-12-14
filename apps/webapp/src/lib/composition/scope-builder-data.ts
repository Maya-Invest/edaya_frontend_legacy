import type { ScopeBuilderDataPort } from '$lib/application/scope-builder-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { fetchGradeSubjectOptions } from '$lib/api/subjects-data';

export function composeScopeBuilderData(): ScopeBuilderDataPort {
	return {
		fetchGradeSubjectOptions: (...args) => fetchGradeSubjectOptions(getBrowserSchoolClient(), ...args),
	};
}
