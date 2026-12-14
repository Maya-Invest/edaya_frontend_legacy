import { getBrowserSchoolClient } from '$lib/api/school-client';
import { messageCounter } from '$lib/application/message-count';
import { authSession } from '$lib/auth/session.svelte';
import { hasPermission } from '$lib/permissions';

export const counter = messageCounter({
	access: () => ({
		staff: authSession.ready && authSession.isLoggedIn && authSession.sessionKind === 'staff',
		school: hasPermission('SCHOOL_MESSAGES_READ'),
		oversight: hasPermission('TEACHER_MESSAGES_REVIEW'),
		identity: [authSession.subjectId, authSession.schoolId, authSession.userId].join('|'),
	}),
	unresolved: async signal => (await getBrowserSchoolClient().queries.getUnresolvedConversationCount({}, { signal })).count,
	hidden: () => document.hidden,
	onVisibility(listener) {
		document.addEventListener('visibilitychange', listener);
		return () => document.removeEventListener('visibilitychange', listener);
	},
	schedule(listener, delay) {
		const timer = setTimeout(listener, delay);
		return () => clearTimeout(timer);
	},
});
