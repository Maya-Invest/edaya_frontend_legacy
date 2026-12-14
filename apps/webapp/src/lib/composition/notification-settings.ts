import type { NotificationSettingsPort } from '$lib/application/notification-settings';
import { saveGuardianNotificationPreferencesMutation, saveNotificationContactMutation } from '$lib/api/mutations/notifications.mutations';
import { authSession } from '$lib/auth/session.svelte';

export function composeNotificationSettings(): NotificationSettingsPort {
	return {
		saveGuardianNotificationPreferencesMutation,
		saveNotificationContactMutation,
		authSession,
	};
}
