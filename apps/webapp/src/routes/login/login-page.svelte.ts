import type { AuthSnapshot } from '$lib/auth/client';
import type { ClassEntry } from '$lib/auth/resolve-post-auth-paths';
import type { appGoto } from '$lib/navigation/app-navigation';
import type { AfterNavigate } from '@sveltejs/kit';
import type { LoginUrlState } from './login-url-state';
import {
	canonicalLoginUrlState,
	isEmailVerifiedRedirect,
	isInvalidVerificationRedirect,
	isLoginAutoSignInRoute,
	isLoginRoute,
	readLoginUrlState,
	writeLoginUrlState,
} from './login-url-state';

export interface LoginPort {
	capabilities: (current: () => boolean) => Promise<{ publicSignup: boolean; connected: boolean }>;
	classEntry: (navigation: AfterNavigate) => Promise<ClassEntry | undefined>;
	check: (current: () => boolean) => Promise<AuthSnapshot | undefined>;
	complete: (account: AuthSnapshot | undefined, entry: { classEntry?: ClassEntry; signal: AbortSignal }) => Promise<boolean>;
	invalidLink: () => void;
	goto: typeof appGoto;
}

export class LoginPageState {
	constructor(private readonly url: () => URL, private readonly port: LoginPort) {}

	apiConnected = $state(false);
	apiChecking = $state(true);
	showSignup = $state(false);
	email = $state('');
	checkingSavedSession = $state(true);
	private invalidLinkShown = false;
	private sessionChecked = false;
	private attempt?: AbortController;
	private disposed = false;

	get showSignupPanel() {
		return this.showSignup || (this.apiChecking && this.url().searchParams.get('panel') === 'signup');
	}

	get urlState() {
		const state = readLoginUrlState(this.url(), { showSignup: this.showSignupPanel });
		return canonicalLoginUrlState(state, { hasEmailIdentity: this.email.trim().length > 0 });
	}

	loadCapabilities = async () => {
		const capability = await this.port.capabilities(() => !this.disposed);
		if (this.disposed)
			return;
		this.showSignup = capability.publicSignup;
		this.apiConnected = capability.connected;
		this.apiChecking = false;
		if (!this.checkingSavedSession && this.url().searchParams.get('panel') === 'signup' && !this.showSignup)
			this.navigate({}, true);
	};

	enter = async (navigation: AfterNavigate) => {
		this.attempt?.abort();
		this.attempt = new AbortController();
		const { signal } = this.attempt;
		const current = () => !signal.aborted;
		const url = navigation.to?.url ?? this.url();
		if (!isLoginRoute(url.pathname))
			return;

		if (isInvalidVerificationRedirect(url) && !this.invalidLinkShown) {
			this.invalidLinkShown = true;
			this.port.invalidLink();
		}

		const verified = isEmailVerifiedRedirect(url);
		if (isLoginAutoSignInRoute(url.pathname) && (verified || !this.sessionChecked)) {
			this.sessionChecked = true;
			try {
				const classEntry = verified ? undefined : await this.port.classEntry(navigation);
				if (!current())
					return;
				const account = verified ? undefined : await this.port.check(current);
				if (!current())
					return;
				if (verified || account) {
					const completed = await this.port.complete(account, { classEntry, signal });
					if (completed || !current())
						return;
				}
			}
			catch {
				// A failed restoration leaves the regular login form available.
			}
		}

		if (!current())
			return;
		this.checkingSavedSession = false;
		if (!this.apiChecking || url.searchParams.get('panel') !== 'signup')
			this.navigate({}, true);
	};

	navigate = (patch: Partial<LoginUrlState>, replaceState = false) => {
		const url = this.url();
		const href = writeLoginUrlState(url, { ...this.urlState, ...patch });
		if (href !== `${url.pathname}${url.search}`)
			void this.port.goto(href, { replaceState, keepFocus: true, noScroll: true });
	};

	dispose = () => {
		this.disposed = true;
		this.attempt?.abort();
	};
}
