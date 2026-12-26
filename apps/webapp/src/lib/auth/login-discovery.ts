import { getContext, setContext } from 'svelte';
import { authClient } from './client';

const discovery = Symbol('login-methods');
export type LoginMethods = ReturnType<typeof authClient.methods>;

export function provideLoginMethods() {
	let pending: LoginMethods | undefined;
	return setContext(discovery, () => pending ??= authClient.methods());
}

export function loginMethods() {
	return getContext<(() => LoginMethods) | undefined>(discovery);
}

let enteringAnonymousLogin = false;

/** Scope the negative session result to this one root redirect, including redirects canceled by Kit. */
export async function openAnonymousLogin(navigate: () => Promise<unknown>) {
	enteringAnonymousLogin = true;
	try {
		await navigate();
	}
	finally {
		enteringAnonymousLogin = false;
	}
}

export async function checkLoginSession(current: () => boolean) {
	if (enteringAnonymousLogin) {
		enteringAnonymousLogin = false;
		return;
	}
	const { data } = await authClient.getSession(current);
	return data ?? undefined;
}
