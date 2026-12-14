import type { ProfilePhotoPolicyPort } from '$lib/application/profile-photo-policy';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';

export function composeProfilePhotoPolicy(): ProfilePhotoPolicyPort {
	return {
		schoolCapabilities: (...args) => getBrowserSchoolClient().authorization.schoolCapabilities(...args),
		authSession,
	};
}
