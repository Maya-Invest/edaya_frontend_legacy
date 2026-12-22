import type { ToolsDependencies } from '../tools-page.svelte';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { updateSchoolTimetableDefaultsMutation } from '$lib/api/mutations/school-timetable.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { fetchSchoolById } from '$lib/api/school-data';
import { entityVersions } from '$lib/entity-versions.svelte';
import { t } from '$lib/i18n';
import { replaceRouteSurface } from '$lib/navigation/route-surface-navigation';
import { ApiError } from '@maya-invest/edaya-api-client';
import { get } from 'svelte/store';
import { browserImportFiles } from '../adapters/import-files';
import { importService } from '../application/imports';
import { composeTimetablePlanning } from './timetable-planning';

export function composeTools(): ToolsDependencies {
	return {
		replace: replaceRouteSurface,
		planning: composeTimetablePlanning(),
		loadSchool: id => fetchSchoolById(getBrowserSchoolClient(), id),
		updateDefaults: updateSchoolTimetableDefaultsMutation,
		imports: {
			workbook: () => import('../adapters/import-workbook'),
			service: importService(() => getBrowserSchoolClient().imports, {
				...browserImportFiles,
				limitMessage: () => get(t)('durableImport.fileLimit'),
			}, runMutation),
			runMutation,
			translate: key => get(t)(key),
			bump: key => entityVersions.bump(key),
			status: error => error instanceof ApiError ? error.status : undefined,
			schedule(callback, delay) {
				const timer = setTimeout(callback, delay);
				return () => clearTimeout(timer);
			},
		},
	};
}
