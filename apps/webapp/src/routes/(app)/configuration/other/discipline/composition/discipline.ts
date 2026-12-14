import type { DisciplinePort } from '../application/discipline';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { catalogNavigation } from '../../../catalog-composition';
import { loadDisciplineSlice, queryDisciplineListPage } from '../lib/discipline-queries';
import { runDisciplineRouteMutation } from '../lib/discipline-route-mutation';

export function composeDiscipline(): DisciplinePort {
	return {
		...catalogNavigation,
		newId: () => `disc-${Date.now().toString(36)}`,
		configureDisciplinaryAction: (...args) => getBrowserSchoolClient().commands.configureDisciplinaryAction(...args),
		removeDisciplinaryAction: (...args) => getBrowserSchoolClient().commands.removeDisciplinaryAction(...args),
		loadDisciplineSlice: (...args) => loadDisciplineSlice(getBrowserSchoolClient, ...args),
		queryDisciplineListPage: (...args) => queryDisciplineListPage(getBrowserSchoolClient, ...args),
		runDisciplineRouteMutation,
	};
}
