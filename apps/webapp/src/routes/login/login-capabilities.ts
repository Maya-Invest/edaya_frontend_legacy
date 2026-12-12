import type { LoginMethods } from '$lib/auth/login-discovery';

export async function loadLoginCapabilities(discover: () => LoginMethods) {
	const { data, error } = await discover();
	return { connected: !error, publicSignup: data?.publicAccountRegistration === true };
}
