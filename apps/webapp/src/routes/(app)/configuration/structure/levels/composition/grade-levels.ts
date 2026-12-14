import type { GradeLevelsPort } from '../application/grade-levels';
import { refreshAppShellData } from '$lib/api/mutations/run-mutation';
import { loadGradeScalesCatalogData } from '$lib/api/report-cards-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadGradeLevelsSlice, queryGradeLevelsListPage } from '../lib/grade-levels-queries';
import { runGradeLevelsRouteMutation } from '../lib/grade-levels-route-mutation';

export function composeGradeLevels(): GradeLevelsPort {
	return {
		getGradeLevels: (...args) => getBrowserSchoolClient().entities.gradeLevels.get(...args),
		configureGrading: (...args) => getBrowserSchoolClient().commands.configureGrading(...args),
		retryGrading: (...args) => getBrowserSchoolClient().commands.retryGrading(...args),
		configureGradeLevel: (...args) => getBrowserSchoolClient().commands.configureGradeLevel(...args),
		deleteGradeLevels: (...args) => getBrowserSchoolClient().entities.gradeLevels.delete(...args),
		newId: () => crypto.randomUUID(),
		refreshAppShellData,
		loadGradeScalesCatalogData: (...args) => loadGradeScalesCatalogData(getBrowserSchoolClient(), ...args),
		loadGradeLevelsSlice,
		queryGradeLevelsListPage,
		runGradeLevelsRouteMutation,
	};
}
