import type { refreshAppShellData } from '$lib/api/mutations/run-mutation';
import type { loadGradeScalesCatalogData } from '$lib/api/report-cards-data';
import type { BoundOperation, SchoolCommand, SchoolEntity } from '$lib/application/school-operations';
import type { GradeLevel } from '$lib/types/school';
import type { CatalogNavigation } from '../../../application/catalog';
import type { loadGradeLevelsSlice, queryGradeLevelsListPage } from '../lib/grade-levels-queries';
import type { runGradeLevelsRouteMutation } from '../lib/grade-levels-route-mutation';

export interface GradeLevelsPort extends CatalogNavigation {
	level: (id: string) => GradeLevel | undefined;
	classCount: (id: string) => number;
	generation: () => number;
	yearId: () => string;
	getGradeLevels: SchoolEntity<'gradeLevels', 'get'>;
	configureGrading: SchoolCommand<'configureGrading'>;
	retryGrading: SchoolCommand<'retryGrading'>;
	configureGradeLevel: SchoolCommand<'configureGradeLevel'>;
	deleteGradeLevels: SchoolEntity<'gradeLevels', 'delete'>;
	newId: () => string;
	refreshAppShellData: typeof refreshAppShellData;
	loadGradeScalesCatalogData: BoundOperation<typeof loadGradeScalesCatalogData>;
	loadGradeLevelsSlice: typeof loadGradeLevelsSlice;
	queryGradeLevelsListPage: typeof queryGradeLevelsListPage;
	runGradeLevelsRouteMutation: typeof runGradeLevelsRouteMutation;
}
