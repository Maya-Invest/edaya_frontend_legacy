import { runMutation } from '$lib/api/mutations/run-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { t } from '$lib/i18n';
import { ApiError } from '@maya-invest/edaya-api-client';
import { get } from 'svelte/store';
import { conversations } from '../application/conversations';

export const schoolConversations = conversations({
	identity: () => `${authSession.subjectId}|${authSession.schoolId}|${authSession.sessionKind}|${authSession.userId}`,
	list: query => getBrowserSchoolClient().queries.listConversations(query),
	get: query => getBrowserSchoolClient().queries.getConversation(query),
	mark: input => getBrowserSchoolClient().commands.markConversationRead(input),
	reply: input => getBrowserSchoolClient().commands.replyConversation(input),
	resolve: input => getBrowserSchoolClient().commands.resolveConversation(input),
	requestId: () => crypto.randomUUID(),
	message: key => get(t)(key),
	failure(error) {
		if (error instanceof ApiError) {
			if (JSON.stringify(error.body)?.includes('CONVERSATION_CHANGED'))
				return 'changed';
			if (error.status === 403 || error.status === 404)
				return 'unavailable';
		}
		return 'other';
	},
	commit: (request, options) => runMutation(request, { ...options, versionKeys: ['inbox'] }),
});
