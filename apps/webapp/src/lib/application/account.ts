import type { updateStaffProfilePhotoMutation } from '$lib/api/mutations/profile-photo.mutations';
import type { resetAppShellBootstrap } from '$lib/auth/bootstrap-app';
import type { authSession } from '$lib/auth/session.svelte';
import type { appGoto, appPath } from '$lib/navigation/app-navigation';

export interface AccountPort {
	updateStaffProfilePhotoMutation: typeof updateStaffProfilePhotoMutation;
	resetAppShellBootstrap: typeof resetAppShellBootstrap;
	authSession: Pick<typeof authSession, 'logout'>;
	appGoto: typeof appGoto;
	appPath: typeof appPath;
}
