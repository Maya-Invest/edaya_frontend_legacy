import type { AcademicContext } from '$lib/academic/academic-store.svelte';
import type { operations } from '$lib/api/schema';
import type { Student } from '$lib/types/school';
import type { DirectoryQuery } from '../lib/directory-page';
import type { StudentPhotoSubmission } from '../lib/student-detail-host';
import type { StudentDraft } from './registration';

export interface StudentDirectory {
	context: Pick<AcademicContext, 'classes' | 'hierarchy' | 'periodId'>;
	schoolId: () => string | undefined | null;
	scope: () => readonly unknown[];
	page: (query: DirectoryQuery, offset: number, limit: number, signal: AbortSignal) => Promise<{ students: Student[]; total: number }>;
	student: (id: string, scope: { classGroupId: string; periodId: string } | undefined, signal: AbortSignal) => Promise<Student | null>;
	photos: (id: string) => Promise<StudentPhotoSubmission[]>;
	denied: (error: unknown) => boolean;
	create: (draft: StudentDraft, schoolId: string, current: () => boolean) => Promise<string | null>;
	navigate: (href: string) => void;
}

export interface ClassDirectory extends StudentDirectory {
	memberIds: (query: operations['queries.getClassRosterMemberIds']['parameters']['query'], signal: AbortSignal) => Promise<{ studentIds: string[] }>;
	issue: typeof import('$lib/api/mutations/documents.mutations').requestDocumentIssuanceMutation;
	issueBatch: typeof import('$lib/api/mutations/documents.mutations').requestDocumentIssuanceBatchMutation;
}
