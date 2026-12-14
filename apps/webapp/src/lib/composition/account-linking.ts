import { readPendingInvitation } from '$lib/api/invitation-cache';
import { fetchAccountInvitationHistory, fetchPendingAccountInvitation } from '$lib/api/invitation-data';
import { resendAccountInvitationMutation, revokeAccountInvitationMutation, sendAccountInvitationMutation } from '$lib/api/mutations/invitation.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { createLinkService } from '$lib/application/account-linking';
import { t } from '$lib/i18n';
import { hasPermission } from '$lib/permissions';
import { get } from 'svelte/store';

export const accountLinks = createLinkService({
	allowed: () => hasPermission('ACCESS_CONTROL_MANAGE'),
	options: destination => getBrowserSchoolClient().queries.getInvitationPhoneOptions(destination ? { destination } : {}),
	cached: readPendingInvitation,
	pending: fetchPendingAccountInvitation,
	entries: fetchAccountInvitationHistory,
	send: sendAccountInvitationMutation,
	resend: resendAccountInvitationMutation,
	revoke: revokeAccountInvitationMutation,
	message: (key, name) => get(t)(key, name === undefined ? undefined : { name }),
});
