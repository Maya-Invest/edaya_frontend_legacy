import type { SchoolCommand } from '$lib/application/school-operations';
import type { loadDisciplineSlice, queryDisciplineListPage } from '../lib/discipline-queries';
import type { runDisciplineRouteMutation } from '../lib/discipline-route-mutation';

export interface DisciplinePort {
	configureDisciplinaryAction: SchoolCommand<'configureDisciplinaryAction'>;
	removeDisciplinaryAction: SchoolCommand<'removeDisciplinaryAction'>;
	loadDisciplineSlice: typeof loadDisciplineSlice;
	queryDisciplineListPage: typeof queryDisciplineListPage;
	runDisciplineRouteMutation: typeof runDisciplineRouteMutation;
}
