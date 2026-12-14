import type { operations } from '$lib/api/schema';
import type { Guardian, Student } from '$lib/types/school';
import type { GuardianPort } from './guardians';

interface People { guardians: Guardian[]; students: Student[] }

export interface GuardianDirectory {
	scope: () => string;
	schoolId: () => string;
	navigate: (href: string) => void;
	directoryQueries: boolean;
	page: (query: NonNullable<operations['queries.getGuardianDirectory']['parameters']['query']>, signal: AbortSignal) => Promise<People & { total: number }>;
	legacyPage: (signal: AbortSignal | undefined, query: { schoolId: string; offset: number; limit: number }) => Promise<People & { totalGuardians: number }>;
	roster: (schoolId: string, signal?: AbortSignal) => Promise<People>;
	detail: (id: string, signal: AbortSignal) => Promise<Guardian | null>;
	commands: GuardianPort;
}
