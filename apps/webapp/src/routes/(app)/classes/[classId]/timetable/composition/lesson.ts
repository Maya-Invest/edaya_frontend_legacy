import type { PlanningActions } from '../application/lesson';
import { academicContext } from '$lib/academic/context.svelte';
import { createAssessmentMutation } from '$lib/api/mutations/evaluation.mutations';
import { reschedulePlanningSlotMutation, updateSessionMutation } from '$lib/api/mutations/planning.mutations';
import { createScheduleMutation, updateScheduleMutation } from '$lib/api/mutations/schedule.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadSubjectsForClass } from '$lib/api/subjects-data';
import { authSession } from '$lib/auth/session.svelte';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { t } from '$lib/i18n';
import { toast } from '$lib/toast.svelte';
import { get } from 'svelte/store';
import { runTimetableRouteMutation } from '../lib/timetable-route-mutation';

export function planningActions(classId: () => string): PlanningActions {
	return {
		identity: () => JSON.stringify([schoolScopeIdentity(), academicContext.periodId, classId()]),
		school: () => authSession.schoolId,
		now: Date.now,
		message: key => get(t)(key),
		notifyError: message => toast.error(message),
		mutate: runTimetableRouteMutation,
		create: input => getBrowserSchoolClient().commands.createSchedule(input),
		materialize: scheduleId => getBrowserSchoolClient().commands.materializeSchedule({ scheduleId }),
		find: id => getBrowserSchoolClient().entities.lessonSessions.get(id),
		remove: id => getBrowserSchoolClient().entities.schedules.delete({ id }),
		subjects: id => loadSubjectsForClass(getBrowserSchoolClient(), id),
		createSchedule: createScheduleMutation,
		updateSchedule: updateScheduleMutation,
		createAssessment: createAssessmentMutation,
		reschedulePlanningSlot: reschedulePlanningSlotMutation,
		updateSession: updateSessionMutation,
	};
}
