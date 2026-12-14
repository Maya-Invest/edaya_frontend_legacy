import type { BoundOperation, SchoolCommand, SchoolEntity } from '$lib/application/school-operations';
import type { CatalogNavigation } from '../../../application/catalog';
import type { loadSubjectCategoriesSlice, querySubjectCategoriesListPage } from '../lib/subject-categories-queries';
import type { runSubjectCategoriesRouteMutation } from '../lib/subject-categories-route-mutation';

export interface SubjectCategoriesPort extends CatalogNavigation {
	configureSubjectCategory: SchoolCommand<'configureSubjectCategory'>;
	deleteSubjectCategories: SchoolEntity<'subjectCategories', 'delete'>;
	newId: () => string;
	loadSubjectCategoriesSlice: BoundOperation<typeof loadSubjectCategoriesSlice>;
	querySubjectCategoriesListPage: BoundOperation<typeof querySubjectCategoriesListPage>;
	runSubjectCategoriesRouteMutation: typeof runSubjectCategoriesRouteMutation;
}
