import type { runMutation } from '$lib/api/mutations/run-mutation';
import type { SchoolCommand } from '$lib/application/school-operations';
import type { authSession } from '$lib/auth/session.svelte';

export interface IdentifierCorrectionPort {
	correctHumanIdentifier: SchoolCommand<'correctHumanIdentifier'>;
	newId: () => string;
	translate: (key: string, vars?: Record<string, string | number>) => string;
	caller: () => string;
	runMutation: typeof runMutation;
	authSession: Pick<typeof authSession, 'schoolId'>;
}
