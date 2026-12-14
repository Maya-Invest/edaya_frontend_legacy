import type { createAccountClient } from '@edaya/web-auth';

export interface NotificationLanguagePort {
	account: Pick<ReturnType<typeof createAccountClient>['authClient'], 'notificationLanguage' | 'selectNotificationLanguage'>;
	session: { readonly authUserId: string | null };
}
