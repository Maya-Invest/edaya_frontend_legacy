import type { saveGuardianNotificationPreferencesMutation, saveNotificationContactMutation } from '$lib/api/mutations/notifications.mutations';
import type { authSession } from '$lib/auth/session.svelte';

export interface NotificationSettingsPort {
	saveGuardianNotificationPreferencesMutation: typeof saveGuardianNotificationPreferencesMutation;
	saveNotificationContactMutation: typeof saveNotificationContactMutation;
	authSession: Pick<typeof authSession, 'authUserId' | 'schoolId' | 'sessionKind' | 'userId'>;
}
