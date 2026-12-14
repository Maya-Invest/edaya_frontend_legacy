import type { AssessmentDirectory } from '../application/directory';
import { academicContext } from '$lib/academic/context.svelte';
import { loadAssessmentForEdit, loadClassEvaluationsPageData } from '$lib/api/assessments-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadSubjectsForClass } from '$lib/api/subjects-data';
import { authSession } from '$lib/auth/session.svelte';
import { nowIso, todayDateInput } from '$lib/date/format';
import { locale, t } from '$lib/i18n';
import { hasPermission } from '$lib/permissions';
import { get } from 'svelte/store';
import { runEvaluationRouteMutation } from '../lib/evaluation-route-mutation';

export function assessmentDirectory(): AssessmentDirectory {
	return {
		identity: () => `${authSession.userId}|${academicContext.schoolScopeId}|${academicContext.yearId}|${academicContext.scopeGeneration}`,
		period: () => academicContext.periodId,
		nextId: () => crypto.randomUUID(),
		today: todayDateInput,
		now: nowIso,
		locale: () => get(locale),
		message: key => get(t)(key),
		allowed: hasPermission,
		mutate: runEvaluationRouteMutation,
		list: (id, period) => loadClassEvaluationsPageData(getBrowserSchoolClient(), id, period),
		subjects: id => loadSubjectsForClass(getBrowserSchoolClient(), id),
		editable: (classId, period, id) => loadAssessmentForEdit(getBrowserSchoolClient(), classId, period, id),
		create: input => getBrowserSchoolClient().commands.createAssessment(input),
		update: input => getBrowserSchoolClient().commands.updateAssessment(input),
		complete: input => getBrowserSchoolClient().commands.completeAssessment(input),
		remove: input => getBrowserSchoolClient().commands.removeAssessment(input),
		review: (assessmentId, signal) => signal
			? getBrowserSchoolClient().queries.getAssessmentMarksReview({ assessmentId }, { signal })
			: getBrowserSchoolClient().queries.getAssessmentMarksReview({ assessmentId }),
		record: input => getBrowserSchoolClient().commands.recordAssessmentResult(input),
		submit: input => getBrowserSchoolClient().commands.submitAssessmentMarks(input),
		requestCorrection: input => getBrowserSchoolClient().commands.requestAssessmentMarksCorrection(input),
		approve: input => getBrowserSchoolClient().commands.approveAssessmentMarksCorrection(input),
		reject: input => getBrowserSchoolClient().commands.rejectAssessmentMarksCorrection(input),
		withdraw: input => getBrowserSchoolClient().commands.withdrawAssessmentMarksCorrection(input),
	};
}
