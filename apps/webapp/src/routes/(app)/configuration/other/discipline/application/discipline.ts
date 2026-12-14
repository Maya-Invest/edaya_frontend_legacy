import type { BoundOperation, SchoolCommand } from '$lib/application/school-operations';
import type { CatalogNavigation } from '../../../application/catalog';
import type { loadDisciplineSlice, queryDisciplineListPage } from '../lib/discipline-queries';
import type { runDisciplineRouteMutation } from '../lib/discipline-route-mutation';

export interface DisciplinePort extends CatalogNavigation {
	newId: () => string;
	configureDisciplinaryAction: SchoolCommand<'configureDisciplinaryAction'>;
	removeDisciplinaryAction: SchoolCommand<'removeDisciplinaryAction'>;
	loadDisciplineSlice: BoundOperation<typeof loadDisciplineSlice>;
	queryDisciplineListPage: BoundOperation<typeof queryDisciplineListPage>;
	runDisciplineRouteMutation: typeof runDisciplineRouteMutation;
}
