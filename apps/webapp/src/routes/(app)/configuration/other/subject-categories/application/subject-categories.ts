import type { SchoolCommand, SchoolEntity } from '$lib/application/school-operations';
import type { loadSubjectCategoriesSlice, querySubjectCategoriesListPage } from '../lib/subject-categories-queries';
import type { runSubjectCategoriesRouteMutation } from '../lib/subject-categories-route-mutation';

export interface SubjectCategoriesPort {
	configureSubjectCategory: SchoolCommand<'configureSubjectCategory'>;
	deleteSubjectCategories: SchoolEntity<'subjectCategories', 'delete'>;
	newId: () => string;
	loadSubjectCategoriesSlice: typeof loadSubjectCategoriesSlice;
	querySubjectCategoriesListPage: typeof querySubjectCategoriesListPage;
	runSubjectCategoriesRouteMutation: typeof runSubjectCategoriesRouteMutation;
}
