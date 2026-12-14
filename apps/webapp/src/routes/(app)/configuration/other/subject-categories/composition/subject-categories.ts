import type { SubjectCategoriesPort } from '../application/subject-categories';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadSubjectCategoriesSlice, querySubjectCategoriesListPage } from '../lib/subject-categories-queries';
import { runSubjectCategoriesRouteMutation } from '../lib/subject-categories-route-mutation';

export function composeSubjectCategories(): SubjectCategoriesPort {
	return {
		configureSubjectCategory: (...args) => getBrowserSchoolClient().commands.configureSubjectCategory(...args),
		deleteSubjectCategories: (...args) => getBrowserSchoolClient().entities.subjectCategories.delete(...args),
		newId: () => crypto.randomUUID(),
		loadSubjectCategoriesSlice,
		querySubjectCategoriesListPage,
		runSubjectCategoriesRouteMutation,
	};
}
