import type { administration } from '$lib/composition/context';

export function discoverTestOtp(request: ReturnType<typeof administration>['authRequest']) {
	let discovery: Promise<boolean> | undefined;
	return () => discovery ??= request<{ otpAccess: boolean }>('testing/capabilities', {}, 'GET').then(({ data }) => data?.otpAccess === true);
}
