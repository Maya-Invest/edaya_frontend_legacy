import type { AccountPort } from '$lib/application/account';
import { updateStaffProfilePhotoMutation } from '$lib/api/mutations/profile-photo.mutations';
import { resetAppShellBootstrap } from '$lib/auth/bootstrap-app';
import { authSession } from '$lib/auth/session.svelte';
import { appGoto, appPath } from '$lib/navigation/app-navigation';

export function composeAccount(): AccountPort {
	return {
		updateStaffProfilePhotoMutation,
		resetAppShellBootstrap,
		authSession,
		appGoto,
		appPath,
	};
}
