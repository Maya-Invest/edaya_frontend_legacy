import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import { ApiError } from '@maya-invest/edaya-api-client';

export interface MutationOptions<T> {
	request: () => Promise<T>;
	/** Ignore UI effects once a different actor or route owns this operation. */
	current?: () => boolean;
	apply?: () => void;
	rollback?: () => void;
	onSuccess?: (result: T) => void | Promise<void>;
	versionKeys?: EntityVersionKey[];
	errorMessage?: string;
	onRequestError?: (message: string) => void;
	successMessage?: string;
}

export interface MutationFeedback {
	bump: (key: EntityVersionKey) => void;
	success: (message: string) => void;
	error: (message: string) => void;
	translate: (key: string) => string;
}

function messageFromApiError(error: ApiError): string | undefined {
	if (error.body && typeof error.body === 'object') {
		const body = error.body as Record<string, unknown>;
		if (typeof body.message === 'string') {
			return body.message;
		}
		if (typeof body.error === 'string') {
			return body.error;
		}
		const nestedError = body.error;
		if (nestedError && typeof nestedError === 'object') {
			const issues = (nestedError as Record<string, unknown>).issues;
			if (Array.isArray(issues)) {
				const firstIssue = issues[0];
				if (firstIssue && typeof firstIssue === 'object' && typeof (firstIssue as Record<string, unknown>).message === 'string') {
					return (firstIssue as Record<string, string>).message;
				}
			}
		}
		if (Array.isArray(body.issues)) {
			const firstIssue = body.issues[0];
			if (firstIssue && typeof firstIssue === 'object' && typeof (firstIssue as Record<string, unknown>).message === 'string') {
				return (firstIssue as Record<string, string>).message;
			}
		}
	}
	return undefined;
}

export function mutationErrorMessage(error: unknown, fallback: string | undefined, translate: MutationFeedback['translate']): string {
	if (error instanceof ApiError) {
		const body = error.body as { code?: string; message?: string; details?: { conflicts?: { kind: string; id: string }[]; assessmentIds?: string[]; lessonSessionIds?: string[]; classSubjectId?: string; actualRevision?: number } } | undefined;
		const calendarErrors: Record<string, string> = {
			ACADEMIC_YEAR_ARCHIVED: 'academic.archivedReadOnly',
			ACADEMIC_YEAR_EXCLUDES_PERIODS: 'academic.excludesPeriods',
			ACADEMIC_PERIOD_OUTSIDE_YEAR: 'academic.outsideYear',
			ACADEMIC_PERIOD_OVERLAP: 'academic.overlap',
			ACADEMIC_YEAR_NOT_DRAFT: 'academic.draftRequired',
			ACADEMIC_PERIOD_NOT_DRAFT: 'academic.draftRequired',
			ACADEMIC_YEAR_HAS_DEPENDENCIES: 'academic.dependencies',
			ACADEMIC_PERIOD_HAS_DEPENDENCIES: 'academic.dependencies',
			ACADEMIC_PERIOD_PARENT_IMMUTABLE: 'academic.parentImmutable',
			ACADEMIC_YEAR_ENROLLMENT_CONFLICT: 'academic.enrollmentConflict',
			DUPLICATE_EMERGENCY_PRIORITY: 'profile.duplicateEmergencyPriority',
			STAFF_ROLE_IN_USE: 'profile.staffRoleInUse',
			NOTIFICATION_TEMPLATES_REMOVED: 'notificationTemplates.error.NOTIFICATION_TEMPLATES_REMOVED',
			NOTIFICATION_TEMPLATE_DOCUMENT_CONFLICT: 'mutation.conflict',
			TRANSFER_EFFECTIVE_BEFORE_ENROLLMENT: 'student.transferBeforeEnrollment',
			method_unavailable: 'notificationTemplates.methodUnavailable',
		};
		if (body?.code && calendarErrors[body.code])
			return translate(calendarErrors[body.code]);
		if (body?.code?.startsWith('SUBJECT_')) {
			const details = body.details;
			const ids = [...(details?.conflicts?.map(row => `${row.kind}: ${row.id}`) ?? []), ...(details?.assessmentIds ?? []), ...(details?.lessonSessionIds ?? [])];
			return [body.message ?? translate('mutation.conflict'), ids.join(', ')].filter(Boolean).join(' — ');
		}
		if (error.status === 409) {
			return translate('mutation.conflict');
		}
		const message = messageFromApiError(error);
		if (message && /dependent records still exist/i.test(message) && fallback) {
			return fallback;
		}
		return message ?? fallback ?? translate('mutation.failed');
	}
	if (error instanceof Error && error.message === 'ACTIVE_ENROLLMENTS' && fallback) {
		return fallback;
	}
	return error instanceof Error && error.message.trim().length > 0
		? error.message
		: fallback ?? translate('mutation.failed');
}

/** One request only. A failed refresh cannot undo a confirmed server commit. */
export async function executeMutation<T>(options: MutationOptions<T>, feedback: MutationFeedback): Promise<T | null> {
	const active = () => !options.current || options.current();
	if (!active())
		return null;
	let result: T;
	try {
		options.apply?.();
		result = await options.request();
	}
	catch (error) {
		if (!active())
			return null;
		try {
			options.rollback?.();
		}
		finally {
			const report = options.onRequestError ?? feedback.error;
			report(mutationErrorMessage(error, options.errorMessage, feedback.translate));
		}
		return null;
	}

	if (!active())
		return null;
	let refreshFailed = false;
	try {
		await options.onSuccess?.(result);
	}
	catch {
		refreshFailed = true;
	}
	if (!active())
		return null;
	for (const key of options.versionKeys ?? []) {
		feedback.bump(key);
	}
	if (refreshFailed) {
		feedback.error(feedback.translate('mutation.savedRefreshFailed'));
	}
	else if (options.successMessage) {
		feedback.success(options.successMessage);
	}
	return result;
}
