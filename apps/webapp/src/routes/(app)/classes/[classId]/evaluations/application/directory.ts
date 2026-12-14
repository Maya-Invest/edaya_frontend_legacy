import type { components } from '$lib/api/schema';
import type { PermissionContext } from '$lib/permission-check';
import type { Subject } from '$lib/types/school';
import type { EvaluationsPageSlice } from '../lib/evaluation-helpers';
import type { EvaluationRouteMutationOptions } from '../lib/evaluation-route-mutation';
import type { MarksReview } from '../lib/grading-task';

type Schema = components['schemas'];
type Command<K extends keyof Schema, R = unknown> = (input: Schema[K]) => Promise<R>;

export interface MarksPort {
	identity: () => string;
	review: (id: string, signal?: AbortSignal) => Promise<MarksReview>;
	locale: () => string;
	message: (key: 'gradeTask.reviewSaved' | 'form.targetUnavailable' | 'dataState.error') => string;
}
export interface AssessmentSetup {
	period: () => string;
	nextId: () => string;
	today: () => string;
	now: () => string;
	mutate: <T>(options: EvaluationRouteMutationOptions<T>) => Promise<T | null>;
	create: Command<'CreateAssessmentCommand', Schema['Assessment']>;
}

export interface AssessmentDirectory extends MarksPort, AssessmentSetup {
	list: (classId: string, period: string) => Promise<Pick<EvaluationsPageSlice, 'evaluations' | 'subjects'>>;
	subjects: (classId: string) => Promise<Subject[]>;
	editable: (classId: string, period: string, id: string) => Promise<Schema['Assessment']>;
	complete: Command<'CompleteAssessmentCommand', Schema['Assessment']>;
	update: Command<'UpdateAssessmentCommand', Schema['Assessment']>;
	remove: Command<'RemoveAssessmentCommand'>;
	allowed: (permission: 'GRADE_MANAGE' | 'GRADE_VALIDATE', scope: Omit<PermissionContext, 'schoolId' | 'academicYearId'>) => boolean;
	record: Command<'RecordAssessmentResultCommand', Schema['AssessmentResult']>;
	submit: Command<'SubmitAssessmentMarksCommand'>;
	requestCorrection: Command<'RequestAssessmentMarksCorrectionCommand'>;
	approve: Command<'ApproveAssessmentMarksCorrectionCommand'>;
	reject: Command<'RejectAssessmentMarksCorrectionCommand'>;
	withdraw: Command<'WithdrawAssessmentMarksCorrectionCommand'>;
}
