import type { components } from '$lib/api/schema';

export interface GradeHistoryPort {
	read: (studentId: string, subject: string | undefined, cursor: string | undefined, signal: AbortSignal) => Promise<components['schemas']['StudentGradeHistoryPage']>;
}
