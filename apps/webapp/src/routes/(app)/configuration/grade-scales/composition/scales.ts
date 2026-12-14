import type { ScalesDependencies } from '../grade-scales-page.svelte';
import { academicContext } from '$lib/academic/context.svelte';
import { loadGradeScalesCatalogData, mapGradeScales } from '$lib/api/report-cards-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { appGoto } from '$lib/navigation/app-navigation';
import { ApiError } from '@maya-invest/edaya-api-client';
import { gradeScaleService } from '../application/scales';
import { runGradeScalesRouteMutation } from '../lib/grade-scales-route-mutation';

export function composeScales(): ScalesDependencies {
	return {
		identity: schoolScopeIdentity,
		replace: (href: string) => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
		service: gradeScaleService({
			schoolId: () => authSession.schoolId ?? academicContext.schools[0]?.id ?? '',
			id: () => crypto.randomUUID(),
			list: schoolId => loadGradeScalesCatalogData(getBrowserSchoolClient(), schoolId),
			denied: error => error instanceof ApiError && (error.status === 403 || error.status === 401),
			configure: input => getBrowserSchoolClient().commands.configureGradeScale(input),
			map: row => mapGradeScales([row])[0]!,
			commit: (request, current, onSuccess) => runGradeScalesRouteMutation({ request, current, onSuccess }),
		}),
	};
}
