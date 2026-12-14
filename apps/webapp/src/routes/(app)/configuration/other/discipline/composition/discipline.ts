import type { DisciplinePort } from '../application/discipline';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadDisciplineSlice, queryDisciplineListPage } from '../lib/discipline-queries';
import { runDisciplineRouteMutation } from '../lib/discipline-route-mutation';

export function composeDiscipline(): DisciplinePort {
	return {
		configureDisciplinaryAction: (...args) => getBrowserSchoolClient().commands.configureDisciplinaryAction(...args),
		removeDisciplinaryAction: (...args) => getBrowserSchoolClient().commands.removeDisciplinaryAction(...args),
		loadDisciplineSlice,
		queryDisciplineListPage,
		runDisciplineRouteMutation,
	};
}
