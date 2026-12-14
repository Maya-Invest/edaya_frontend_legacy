import type { BoundOperation, SchoolCommand, SchoolQuery } from '$lib/application/school-operations';
import type { authSession } from '$lib/auth/session.svelte';
import type { hasAnyPermission } from '$lib/permissions';
import type { loadNotificationsSlice, queryNotificationsListPage } from '../lib/notifications-queries';
import type { runNotificationsRouteMutation } from '../lib/notifications-route-mutation';

export interface NotificationsPort {
	getSchoolMessagingMethods: SchoolQuery<'getSchoolMessagingMethods'>;
	getNotificationTemplatePreview: SchoolQuery<'getNotificationTemplatePreview'>;
	updateSchoolNotificationConfiguration: SchoolCommand<'updateSchoolNotificationConfiguration'>;
	authSession: Pick<typeof authSession, 'schoolId' | 'userId'>;
	hasAnyPermission: typeof hasAnyPermission;
	loadNotificationsSlice: BoundOperation<typeof loadNotificationsSlice>;
	queryNotificationsListPage: BoundOperation<typeof queryNotificationsListPage>;
	runNotificationsRouteMutation: typeof runNotificationsRouteMutation;
}
