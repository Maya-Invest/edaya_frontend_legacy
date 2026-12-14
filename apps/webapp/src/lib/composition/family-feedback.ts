import type { FeedbackRoutePort } from '$lib/application/family-feedback';
import { academicContext } from '$lib/academic/context.svelte';
import { feedbackCommit } from '$lib/adapters/feedback-mutation';
import { runRouteMutation } from '$lib/api/mutations/route-mutation';
import { authSession } from '$lib/auth/session.svelte';
import { t } from '$lib/i18n';
import { appGoto } from '$lib/navigation/app-navigation';
import { ApiError } from '@maya-invest/edaya-api-client';
import { get } from 'svelte/store';

export function feedbackRoute(): FeedbackRoutePort {
	return {
		identity: () => JSON.stringify([authSession.authUserId, authSession.userId, authSession.schoolId, academicContext.yearId, academicContext.scopeGeneration]),
		navigate: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
		denied: error => error instanceof ApiError && (error.status === 401 || error.status === 403),
		commit: feedbackCommit(runRouteMutation, key => get(t)(key)),
	};
}
