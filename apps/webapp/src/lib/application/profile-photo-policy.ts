import type { SchoolAuthorization } from '$lib/application/school-operations';
import type { authSession } from '$lib/auth/session.svelte';

export interface ProfilePhotoPolicyPort {
	schoolCapabilities: SchoolAuthorization<'schoolCapabilities'>;
	authSession: Pick<typeof authSession, 'schoolId'>;
}
