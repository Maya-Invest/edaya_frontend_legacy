import type { NotificationLogPort } from '../application/notification-log';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { ApiError } from '@maya-invest/edaya-api-client';

export function composeNotificationLog(): NotificationLogPort {
	return {
		listNotificationDeliveries: (...args) => getBrowserSchoolClient().queries.listNotificationDeliveries(...args),
		getNotificationDeliveryInspection: (...args) => getBrowserSchoolClient().queries.getNotificationDeliveryInspection(...args),
		status: error => error instanceof ApiError ? error.status : undefined,
		authSession,
	};
}
