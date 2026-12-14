import type { DocumentIssuance, RequestDocumentIssuanceInput } from '$lib/api/documents-types';
import type { components } from '$lib/api/schema';
import type { SubjectCategoryOption } from '$lib/api/subject-categories-data';
import type { UpdateSubjectInput } from '$lib/subjects/update-subject';
import type { PlanningEvent, Subject, TimetableSchedule } from '$lib/types/school';
import type { TeachingRouteMutationOptions } from '../lib/teaching-route-mutation';

interface Feedback { successMessage?: string }
type Offer = components['schemas']['SetClassSubjectOfferedCommand'];

export interface TeachingDirectory {
	identity: () => string;
	subjects: (classId: string, signal?: AbortSignal) => Promise<Subject[]>;
	revisions: (subjectId: string) => Promise<Record<string, number>>;
	categories: (schoolId: string) => Promise<SubjectCategoryOption[]>;
	update: (input: UpdateSubjectInput & Feedback) => Promise<boolean>;
	create: (input: Feedback & {
		classGroupId: string;
		name: string;
		categoryId: string;
		color: Subject['color'];
		disciplineId?: string | null;
		code?: string | null;
		coefficient?: number | null;
		reportModuleId?: string | null;
		expectedReportConfigurationRevision?: number;
		shortName?: string | null;
		isOptional?: boolean;
	}) => Promise<string | null>;
	schedule: (input: Feedback & {
		classGroupId: string;
		scheduleKind?: TimetableSchedule['scheduleKind'];
		title: string;
		classSubjectId?: string;
		day: PlanningEvent['day'];
		startTime: string;
		endTime: string;
		weekStart: Date;
		isRecurring?: boolean;
		specificDate?: string;
	}) => Promise<string | null>;
	document: (input: Omit<RequestDocumentIssuanceInput, 'requestId' | 'locale'> & Feedback & {
		requestId?: string;
		locale?: RequestDocumentIssuanceInput['locale'];
		openWhenReady?: boolean;
		onError?: (message: string) => void;
	}) => Promise<DocumentIssuance | null>;
	offer: (input: Offer) => Promise<unknown>;
	remove: (id: string) => Promise<unknown>;
	mutate: <T>(options: TeachingRouteMutationOptions<T>) => Promise<T | null>;
}

export function subjectOfferings(port: Pick<TeachingDirectory, 'mutate' | 'offer'>, identity: () => string) {
	const pending = new Map<string, string>();
	return async ({ classSubjectId, isOffered, expectedParticipationRevision, successMessage }: Offer & Feedback) => {
		const scope = identity();
		if (pending.get(classSubjectId) === scope)
			return false;
		pending.set(classSubjectId, scope);
		try {
			const result = await port.mutate({
				current: () => identity() === scope,
				request: () => port.offer({ classSubjectId, isOffered, expectedParticipationRevision }),
				successMessage,
				versionKeys: ['subjects', 'subjectEnrollments', 'attendance', 'evaluations', 'planning', 'reportCards'],
			});
			return identity() === scope && result !== null;
		}
		finally {
			if (pending.get(classSubjectId) === scope)
				pending.delete(classSubjectId);
		}
	};
}
