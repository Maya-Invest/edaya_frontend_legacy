import { academicContext } from '$lib/academic/context.svelte';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadIncidentRouteData } from '$lib/api/school-life-data';
import { incidentService } from '$lib/application/incidents';
import { authSession } from '$lib/auth/session.svelte';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { nowIso } from '$lib/date/format';
import { runStudentRouteMutation } from '../lib/student-route-mutation';

export function createStudentIncidents() {
	return incidentService({
		identity: schoolScopeIdentity,
		id: () => crypto.randomUUID(),
		now: nowIso,
		commit: options => runStudentRouteMutation({ ...options, versionKeys: ['students', 'incidents'] }),
		async list() {
			const schoolId = academicContext.schoolScopeId || authSession.schoolId || academicContext.schools[0]?.id || '';
			if (!schoolId)
				return { incidents: [], students: [] };
			return loadIncidentRouteData(getBrowserSchoolClient(), { schoolId, academicYearId: academicContext.yearId });
		},
		record: input => getBrowserSchoolClient().commands.recordIncident(input),
		involve: input => getBrowserSchoolClient().commands.addStudentInvolvement(input),
	});
}
