import type { LoginMethods } from '$lib/auth/login-discovery';
import { checkBrowserApiHealth } from '$lib/api/check-api-health';

export async function loadLoginCapabilities(discover: () => LoginMethods) {
	const { data, error } = await discover();
	// Method discovery can fail while email sign-in is still reachable.
	const connected = !error || (await checkBrowserApiHealth()).connected;
	return { connected, publicSignup: data?.publicAccountRegistration === true };
}
