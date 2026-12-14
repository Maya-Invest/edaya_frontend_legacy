import { enrichInboxSenders, fetchInboxDeliveries, fetchInboxPage, toInboxDelivery } from '$lib/api/notifications-inbox-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { entityVersions } from '$lib/entity-versions.svelte';
import { t } from '$lib/i18n';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { ApiError } from '@maya-invest/edaya-api-client';
import { get } from 'svelte/store';
import { personalInbox } from '../application/inbox';
import { runInboxRouteMutation } from '../lib/inbox-route-mutation';

export function createInbox() {
	const versions = new RouteVersionSnapshot(['inbox']);
	return {
		versions,
		...personalInbox({
			identity: () => [authSession.schoolId, authSession.subjectId, authSession.sessionKind, authSession.userId].join('|'),
			recipient() {
				const { subjectId, sessionKind: recipientKind, userId: recipientId } = authSession;
				return subjectId && recipientKind && recipientId ? { subjectId, recipientKind, recipientId } : null;
			},
			page: (recipient, filters, limit) => fetchInboxPage(getBrowserSchoolClient(), recipient, filters, limit),
			more: (recipient, filters, offset) => fetchInboxDeliveries(getBrowserSchoolClient(), recipient, filters, offset),
			async find(id) {
				try {
					return toInboxDelivery(await getBrowserSchoolClient().entities.messageDeliveries.get(id));
				}
				catch (error) {
					if (!(error instanceof ApiError && error.status === 404))
						throw error;
				}
			},
			enrich: async row => (await enrichInboxSenders(getBrowserSchoolClient(), [row]))[0],
			denied: () => new ApiError(403, {}),
			async read(deliveryId, current, apply) {
				const result = await runInboxRouteMutation({
					current,
					request: () => getBrowserSchoolClient().commands.markDeliveryRead({ deliveryId }),
					successMessage: get(t)('account.inbox.markedRead'),
					async onSuccess(raw) {
						entityVersions.bump('inbox');
						if (current())
							await apply(toInboxDelivery(raw));
					},
				});
				return result !== null;
			},
		}),
	};
}
