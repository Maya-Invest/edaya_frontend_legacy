import type { TestOtpAccess } from '@edaya/web-auth/testing';
import { authRequest } from '$lib/auth/client';
import { testOtpAvailable } from '$lib/smart-components/test-otp-panel/capabilities';

export const testOtpAccess: TestOtpAccess = {
	available: testOtpAvailable,
	read: challenge => authRequest('testing/otp', { challenge }),
};
