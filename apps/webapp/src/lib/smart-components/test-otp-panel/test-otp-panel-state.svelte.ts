import type { PrimaryStatus } from '@edaya/web-auth';
import type { TestOtpAccess } from '@edaya/web-auth/testing';
import { createTestOtpState, TestOtpController } from '@edaya/web-auth/testing';

export class TestOtpPanelState extends TestOtpController {
	constructor(access: TestOtpAccess, primary: () => PrimaryStatus | null, busy: () => boolean, now: () => number, onCode?: (code: string) => void, onClear?: (code: string) => void) {
		const state = $state(createTestOtpState());
		super(state, access, primary, busy, now, onCode, onClear);
	}
}
