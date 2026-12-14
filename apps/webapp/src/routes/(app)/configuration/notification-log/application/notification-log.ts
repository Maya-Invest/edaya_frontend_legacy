import type { SchoolQuery } from '$lib/application/school-operations';
import type { authSession } from '$lib/auth/session.svelte';

export interface NotificationLogPort {
	listNotificationDeliveries: SchoolQuery<'listNotificationDeliveries'>;
	getNotificationDeliveryInspection: SchoolQuery<'getNotificationDeliveryInspection'>;
	status: (error: unknown) => number | undefined;
	authSession: Pick<typeof authSession, 'grants' | 'schoolId' | 'userId'>;
}
