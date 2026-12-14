import { academicContext } from '$lib/academic/context.svelte';
import { deliveryRecipientName, fetchAnnouncementPeople, fetchAnnouncements } from '$lib/api/announcements-data';
import { listAllEntityPages } from '$lib/api/entity-list-filters';
import { safeOptionalEntityList } from '$lib/api/safe-entity-access';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { t } from '$lib/i18n';
import { appGoto } from '$lib/navigation/app-navigation';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { queryClient } from '$lib/queries/client';
import { toast } from '$lib/toast.svelte';
import { get } from 'svelte/store';
import { announcementService } from '../application/announcements';
import { runAnnouncementRouteMutation } from '../lib/announcement-route-mutation';

export function createAnnouncements() {
	return {
		versions: new RouteVersionSnapshot(['announcements']),
		...announcementService({
			scope: () => ({ identity: schoolScopeIdentity(), actor: authSession.userId, schoolId: authSession.schoolId, year: academicContext.yearId, permitted: Boolean(authSession.grants) }),
			now: Date.now,
			error: key => toast.error(get(t)(key)),
			navigate: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
			async list(signal) {
				const id = authSession.schoolId ?? academicContext.schools[0]?.id ?? '';
				return id ? safeOptionalEntityList(() => fetchAnnouncements(queryClient(), id, signal)) : [];
			},
			deliveries(announcementId, signal) {
				const client = getBrowserSchoolClient();
				return listAllEntityPages(query => client.entities.messageDeliveries.list(query), { baseQuery: { announcementId }, signal });
			},
			people: (school, year, refs, signal) => fetchAnnouncementPeople(getBrowserSchoolClient(), school, year, refs, signal),
			recipient: deliveryRecipientName,
			createAnnouncement: input => getBrowserSchoolClient().commands.createAnnouncement(input),
			updateAnnouncement: input => getBrowserSchoolClient().commands.updateAnnouncement(input),
			addTarget: input => getBrowserSchoolClient().commands.addTarget(input),
			removeAnnouncementTarget: input => getBrowserSchoolClient().commands.removeAnnouncementTarget(input),
			publishAnnouncement: input => getBrowserSchoolClient().commands.publishAnnouncement(input),
			archiveAnnouncement: input => getBrowserSchoolClient().commands.archiveAnnouncement(input),
			removeAnnouncement: input => getBrowserSchoolClient().commands.removeAnnouncement(input),
			commit: runAnnouncementRouteMutation,
		}),
	};
}
