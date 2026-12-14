import type { NotificationsPort } from '../application/notifications';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { hasAnyPermission } from '$lib/permissions';
import { loadNotificationsSlice, queryNotificationsListPage } from '../lib/notifications-queries';
import { runNotificationsRouteMutation } from '../lib/notifications-route-mutation';

export function composeNotifications(): NotificationsPort {
	return {
		getSchoolMessagingMethods: (...args) => getBrowserSchoolClient().queries.getSchoolMessagingMethods(...args),
		getNotificationTemplatePreview: (...args) => getBrowserSchoolClient().queries.getNotificationTemplatePreview(...args),
		updateSchoolNotificationConfiguration: (...args) => getBrowserSchoolClient().commands.updateSchoolNotificationConfiguration(...args),
		authSession,
		hasAnyPermission,
		loadNotificationsSlice: (...args) => loadNotificationsSlice(getBrowserSchoolClient, ...args),
		queryNotificationsListPage: (...args) => queryNotificationsListPage(getBrowserSchoolClient, ...args),
		runNotificationsRouteMutation,
	};
}
