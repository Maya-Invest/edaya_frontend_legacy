import type { EventsDependencies } from '../events-page.svelte';
import { academicContext } from '$lib/academic/context.svelte';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadIncidentById, loadIncidentInvolvements, loadIncidentResolveModalData, loadIncidentRouteData, loadIncidentSanctions } from '$lib/api/school-life-data';
import { eventService } from '$lib/application/incidents';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { appGoto } from '$lib/navigation/app-navigation';
import { queryClient } from '$lib/queries/client';
import { runEventRouteMutation } from '../lib/event-route-mutation';

export function composeEvents(): EventsDependencies {
	return {
		replace: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
		service: eventService({
			identity: schoolScopeIdentity,
			id: () => Date.now().toString(36),
			requestId: () => crypto.randomUUID(),
			now: () => new Date().toISOString(),
			commit: runEventRouteMutation,
			async list() {
				const schoolId = academicContext.schoolScopeId || academicContext.schools[0]?.id || '';
				if (!schoolId)
					return { incidents: [], students: [] };
				return loadIncidentRouteData(queryClient(), { schoolId, academicYearId: academicContext.yearId });
			},
			read: id => loadIncidentById(queryClient(), id),
			lessons: (input, signal) => queryClient().queries.getIncidentLessonOptions(input, { signal }),
			involvements: id => loadIncidentInvolvements(getBrowserSchoolClient(), id),
			sanctions: (id, names) => loadIncidentSanctions(getBrowserSchoolClient(), id, names),
			resolution: id => loadIncidentResolveModalData(getBrowserSchoolClient(), id),
			record: input => getBrowserSchoolClient().commands.recordIncident(input),
			involve: input => getBrowserSchoolClient().commands.addStudentInvolvement(input),
			update: input => getBrowserSchoolClient().commands.updateIncident(input),
			remove: input => getBrowserSchoolClient().commands.removeIncident(input),
			resolve: input => getBrowserSchoolClient().commands.resolveIncidentWithOutcomes(input),
			takeOver: input => getBrowserSchoolClient().commands.takeOverTeacherIncident(input),
		}),
	};
}
