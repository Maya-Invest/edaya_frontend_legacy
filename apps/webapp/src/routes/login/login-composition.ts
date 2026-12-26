import { completeAuthSignIn } from '$lib/auth/complete-sign-in';
import { gatedClassEntry } from '$lib/auth/enforce-login-gate';
import { checkLoginSession, provideLoginMethods } from '$lib/auth/login-discovery';
import { t } from '$lib/i18n';
import { appGoto } from '$lib/navigation/app-navigation';
import { toast } from '$lib/toast.svelte';
import { get } from 'svelte/store';
import { loadLoginCapabilities } from './login-capabilities';
import { LoginPageState } from './login-page.svelte';

export function loginPage(url: () => URL) {
	const methods = provideLoginMethods();
	return new LoginPageState(url, {
		capabilities: current => loadLoginCapabilities(methods, current),
		classEntry: gatedClassEntry,
		check: checkLoginSession,
		complete: (account, entry) => completeAuthSignIn(
			get(t)(account ? 'auth.welcome' : 'auth.emailVerifiedSignIn'),
			entry.classEntry ? { replaceState: true } : undefined,
			undefined,
			account,
			entry,
		),
		invalidLink: () => toast.error(get(t)('auth.invalidVerificationLink')),
		goto: appGoto,
	});
}
