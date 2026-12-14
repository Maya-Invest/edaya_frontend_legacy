import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { NotificationsPageState } from '../notifications-page.svelte';
import type { NotificationsPageSlice } from './notifications-helpers';
import { academicContext } from '$lib/academic/context.svelte';
import { fetchSchoolNotificationConfiguration } from '$lib/api/notification-templates-data';
import { authSession } from '$lib/auth/session.svelte';
import { resolvePageLoad } from '$lib/queries/page-status';
import { emptyNotificationsSlice } from './notifications-helpers';

function resolveSchoolId(): string | null {
	return authSession.schoolId ?? academicContext.schools[0]?.id ?? null;
}

export async function loadNotificationsSlice(currentClient: typeof getBrowserSchoolClient): Promise<NotificationsPageSlice> {
	const schoolId = resolveSchoolId();
	if (!schoolId) {
		return emptyNotificationsSlice();
	}

	const configuration = await fetchSchoolNotificationConfiguration(input => currentClient().queries.getSchoolNotificationConfiguration(input));
	return { schoolId, settings: configuration.settings, availability: configuration.availability ?? null };
}

export function queryNotificationsListPage(currentClient: typeof getBrowserSchoolClient, state: NotificationsPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyNotificationsSlice(),
		load: async (signal) => {
			const data = await loadNotificationsSlice(currentClient);
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: data => Boolean(data.settings),
		errorMessage: 'Unable to load notification settings.',
	}, request);
}
