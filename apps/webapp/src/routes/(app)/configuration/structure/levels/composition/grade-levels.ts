import type { GradeLevelsPort } from '../application/grade-levels';
import { academicContext } from '$lib/academic/context.svelte';
import { refreshAppShellData } from '$lib/api/mutations/run-mutation';
import { loadGradeScalesCatalogData } from '$lib/api/report-cards-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { catalogNavigation } from '../../../catalog-composition';
import { loadGradeLevelsSlice, queryGradeLevelsListPage } from '../lib/grade-levels-queries';
import { runGradeLevelsRouteMutation } from '../lib/grade-levels-route-mutation';

export function composeGradeLevels(): GradeLevelsPort {
	return {
		...catalogNavigation,
		level: id => academicContext.gradeLevelById(id),
		classCount: id => academicContext.classes.filter(entry => entry.gradeLevelId === id).length,
		generation: () => academicContext.scopeGeneration,
		yearId: () => academicContext.yearId,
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
