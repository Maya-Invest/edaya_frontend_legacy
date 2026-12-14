import type { SubjectCategoriesPort } from '../application/subject-categories';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { catalogNavigation } from '../../../catalog-composition';
import { loadSubjectCategoriesSlice, querySubjectCategoriesListPage } from '../lib/subject-categories-queries';
import { runSubjectCategoriesRouteMutation } from '../lib/subject-categories-route-mutation';

export function composeSubjectCategories(): SubjectCategoriesPort {
	return {
		...catalogNavigation,
		configureSubjectCategory: (...args) => getBrowserSchoolClient().commands.configureSubjectCategory(...args),
		deleteSubjectCategories: (...args) => getBrowserSchoolClient().entities.subjectCategories.delete(...args),
		newId: () => crypto.randomUUID(),
		loadSubjectCategoriesSlice: (...args) => loadSubjectCategoriesSlice(getBrowserSchoolClient, ...args),
		querySubjectCategoriesListPage: (...args) => querySubjectCategoriesListPage(getBrowserSchoolClient, ...args),
		runSubjectCategoriesRouteMutation,
	};
}
