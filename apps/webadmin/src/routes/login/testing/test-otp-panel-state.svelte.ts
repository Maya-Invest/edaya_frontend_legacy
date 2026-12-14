import type { Administration } from '$lib/composition/context';
import type { PrimaryStatus } from '@edaya/web-auth';
import { createTestOtpState, TestOtpController } from '@edaya/web-auth/testing';
import { discoverTestOtp } from './capabilities';

export class TestOtpPanelState extends TestOtpController {
	constructor(dependencies: Pick<Administration, 'authRequest'>, primary: () => PrimaryStatus | null, busy: () => boolean, now: () => number, onCode?: (code: string) => void, onClear?: (code: string) => void) {
		const { authRequest } = dependencies;
		const state = $state(createTestOtpState());
		super(state, { available: discoverTestOtp(authRequest), read: challenge => authRequest('testing/otp', { challenge }) }, primary, busy, now, onCode, onClear);
	}
}
