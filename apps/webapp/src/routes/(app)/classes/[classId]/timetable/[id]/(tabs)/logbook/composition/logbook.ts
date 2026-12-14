import type { LogbookPort } from '../application/logbook';
import { getBrowserSchoolClient, routeReadClient } from '$lib/api/school-client';
import { loadPlanningOccurrenceDetail } from '$lib/api/session-detail-data';
import { authSession } from '$lib/auth/session.svelte';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { t } from '$lib/i18n';
import { get } from 'svelte/store';
import { runTimetableRouteMutation } from '../../../../lib/timetable-route-mutation';

export const logbookPort: LogbookPort = {
	identity: schoolScopeIdentity,
	nextId: () => crypto.randomUUID(),
	subject: () => authSession.subjectId,
	message: key => get(t)(key),
	read: (session, signal) => loadPlanningOccurrenceDetail(routeReadClient(signal), session),
	workflow: proposal => getBrowserSchoolClient().queries.getTeacherWorkflowState({ proposal }),
	save: input => getBrowserSchoolClient().commands.saveTeacherLogbook(input),
	requestCorrection: input => getBrowserSchoolClient().commands.requestTeacherCorrection(input),
	reviseCorrection: input => getBrowserSchoolClient().commands.reviseTeacherCorrection(input),
	validate: input => getBrowserSchoolClient().commands.validateTeacherLogbook(input),
	mutate: runTimetableRouteMutation,
};
