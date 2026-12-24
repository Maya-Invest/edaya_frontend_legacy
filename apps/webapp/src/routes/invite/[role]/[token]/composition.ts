import type { InvitationDependencies } from './state.svelte';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { openInvitationWorkspace } from '$lib/application/invitation';
import { resetBootstrapSession } from '$lib/auth/bootstrap';
import { completeAuthSignIn } from '$lib/auth/complete-sign-in';
import { switchInvitationAccount } from '$lib/auth/invitation-claims';
import { workspace } from '$lib/composition/workspace';
import { mobileAppStoreUrls } from '$lib/env/app-env';
import { prepareCreationOnboarding } from '$lib/onboarding/creation-admission';
import { ApiError } from '@maya-invest/edaya-api-client';
import { SvelteURLSearchParams } from 'svelte/reactivity';
import { onboardingContext } from '../../../onboarding/context.svelte';

export function composeInvitation(): InvitationDependencies {
	return {
		invitations: workspace().invitations,
		readToken: () => page.params.token === 'link' ? new SvelteURLSearchParams(page.url.hash.slice(1)).get('token') ?? '' : page.params.token?.trim() ?? '',
		stores: mobileAppStoreUrls,
		switchAccount: switchInvitationAccount,
		resetSession: resetBootstrapSession,
		open: (result, current) => openInvitationWorkspace(result, {
			prepare: prepareCreationOnboarding,
			resetOnboarding: () => onboardingContext.reset(),
			resetSession: resetBootstrapSession,
			signIn: schoolId => completeAuthSignIn(undefined, { replaceState: true }, schoolId),
		}, current),
		failure: reason => reason instanceof ApiError
			? { code: (reason.body as { code?: string })?.code, status: reason.status }
			: {},
		removeToken() {
			if (typeof window !== 'undefined')
				window.history.replaceState({}, '', resolve('/invite'));
		},
		async copy() {
			if (typeof window === 'undefined' || !navigator.clipboard)
				return false;
			const link = new URL(window.location.href);
			link.searchParams.delete('b');
			await navigator.clipboard.writeText(link.href);
			return true;
		},
	};
}
