import type { LoginMethods } from '$lib/auth/login-discovery';
import { checkBrowserApiHealth } from '$lib/api/check-api-health';

export async function loadLoginCapabilities(discover: () => LoginMethods, current: () => boolean) {
	const { data, error } = await discover();
	// Method discovery can fail while email sign-in is still reachable.
	const connected = !error || (current() && (await checkBrowserApiHealth()).connected);
	return { connected, publicSignup: data?.publicAccountRegistration === true };
}
