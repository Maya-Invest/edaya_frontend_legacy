import type { PasswordlessPort } from '$lib/application/passwordless';
import type { AuthFailure, AuthOutcome, AuthTerms, PrimaryStatus } from '$lib/auth/client';
import { fakePort, testClock } from '@edaya/web-testing';
import { beforeEach, describe, expect, test } from 'bun:test';

const calls: Array<{ method: string; args: unknown[] }> = [];
let outcome: { data: AuthOutcome | null; error: AuthFailure | null };
let termsResponse: { data: AuthTerms | null; error: AuthFailure | null };
let readTerms: () => Promise<typeof termsResponse>;
let peek: () => Promise<{ data: { challenge: string; otp: string; expiresAt: number } | null; error: null }>;
const methods = ['startOtp', 'resendOtp', 'linkIdentifier', 'enroll', 'verifyOtp', 'verifyTotp', 'recover', 'confirmEnrollment'];
function dependencies(): PasswordlessPort {
	const clock = testClock(Date.now());
	const record = (method: string) => async (...args: unknown[]) => {
		calls.push({ method, args });
		return outcome;
	};
	return {
		account: fakePort<PasswordlessPort['account']>({
			...Object.fromEntries(methods.map(method => [method, record(method)])),
			terms: () => readTerms(),
		}),
		translate: key => key,
		now: clock.now,
		newId: clock.id,
	};
}
const otpAccess = { available: async () => true, read: () => peek() };
const { PasswordlessPanelState } = await import('../../src/lib/smart-components/passwordless-panel/passwordless-panel-state.svelte');
const { TestOtpPanelState } = await import('../../src/lib/smart-components/test-otp-panel/test-otp-panel-state.svelte');
const primary = (challenge = 'first'): PrimaryStatus => ({ state: 'primary_required', challenge, lifecycle: 'pending', channel: 'email', delivery: 'sent', expiresAt: 1000, nextResendAt: 100, serverNow: 0, actions: { resend: true, sms: false } });
const input = { email: 'person@edaya.test', locale: 'en' as const, recoveryEligible: false, enroll: false, link: false, onComplete: async () => {} };
beforeEach(() => {
	calls.length = 0;
	termsResponse = { data: { enforced: false, document: null }, error: null };
	readTerms = async () => termsResponse;
	outcome = { data: primary(), error: null };
	peek = async () => ({ data: { challenge: 'first', otp: '123456', expiresAt: 1000 }, error: null });
});
describe('shared authentication state ownership', () => {
	test('validates contacts and preserves retry identity after transport failure', async () => {
		const state = new PasswordlessPanelState(dependencies());
		await state.submit({ ...input, email: 'incomplete' }); expect(calls).toHaveLength(0); expect(state.error).toBe('auth.invalidContact');
		outcome = { data: null, error: { code: 'network_error', message: 'offline' } };
		await state.loadTerms('en'); await state.submit(input); const request = calls[0]!.args[0]; expect(state.busy).toBe(false); expect(state.retryRequest).not.toBeNull();
		outcome = { data: primary(), error: null }; await state.retry(input.onComplete);
		expect(calls[1]!.args[0]).toEqual(request); expect(state.challenge).toBe('first'); expect(state.error).toBe('');
	});
	test('owns enrollment, primary, authenticator, recovery and linked-contact requests', async () => {
		for (const [stage, recovery, enroll, expected] of [
			['form', false, true, 'enroll'],
			['primary_required', false, false, 'verifyOtp'],
			['enrollment_required', false, false, 'confirmEnrollment'],
			['totp_required', false, false, 'verifyTotp'],
			['totp_required', true, false, 'recover'],
		] as const) {
			const state = new PasswordlessPanelState(dependencies()); state.state = stage; state.recovery = recovery; state.challenge = 'challenge'; state.code = 'code';
			await state.submit({ ...input, enroll }); expect(calls.at(-1)?.method).toBe(expected);
		}
		await new PasswordlessPanelState(dependencies()).submit({ ...input, link: true }); expect(calls.at(-1)?.method).toBe('linkIdentifier');
	});
	test('enters a test code via callback and discards it after challenge replacement, expiry or hiding', async () => {
		let entered = '';
		let cleared = 0;
		const ready = new TestOtpPanelState(otpAccess, () => primary(), () => false, () => 0, (code) => { entered = code; }, () => { cleared++; });
		ready.synchronize();
		await ready.enter();
		expect(entered).toBe('123456');
		expect(ready.entered).toBe(true);
		expect(calls).toHaveLength(0);

		for (const change of ['replace', 'expire', 'hide'] as const) {
			let current = primary(); let now = 0; let finish!: (value: Awaited<ReturnType<typeof peek>>) => void;
			let filled = '';
			peek = () => new Promise((resolve) => { finish = resolve; });
			const state = new TestOtpPanelState(otpAccess, () => current, () => false, () => now, (code) => { filled = code; }, () => { filled = ''; }); state.synchronize();
			const read = state.enter();
			if (change === 'replace')
				current = primary('next');
			if (change === 'expire')
				now = 1001;
			if (change === 'hide')
				state.visible = false;
			state.synchronize(); finish({ data: { challenge: 'first', otp: '123456', expiresAt: 1000 }, error: null }); await read;
			expect(state.otp).toBe(''); expect(state.loading).toBe(false); expect(filled).toBe('');
		}
		expect(cleared).toBe(0);
	});
});

const publishedTerms = (version = 'v1'): AuthTerms => ({ enforced: true, document: { version, locale: 'en', title: 'Terms', status: 'published', documentHash: `${version}-hash`, sections: [{ heading: 'Use', paragraphs: ['Use responsibly.'] }] } });
describe('terms acceptance before authentication', () => {
	test('fails closed before loading and sends the displayed version only after explicit acceptance', async () => {
		termsResponse = { data: publishedTerms(), error: null };
		const state = new PasswordlessPanelState(dependencies());
		await state.submit(input); expect(calls).toHaveLength(0);
		await state.loadTerms('en');
		state.termsDialogOpen = true;
		await state.submit(input); expect(calls).toHaveLength(0);
		state.termsAccepted = true;
		await state.submit(input);
		expect((calls[0]!.args[0] as { termsAcceptance: unknown }).termsAcceptance).toEqual({ version: 'v1', locale: 'en', accepted: true });
		expect(state.termsAccepted).toBe(true);
		expect(state.state).toBe('primary_required');
	});
	test('changing identity or restarting clears acceptance; dismissing the dialog alone preserves it', async () => {
		termsResponse = { data: publishedTerms(), error: null };
		const state = new PasswordlessPanelState(dependencies());
		await state.loadTerms('en'); state.setIdentity(input.email); state.termsAccepted = true;
		state.termsDialogOpen = false; expect(state.termsReady).toBe(true);
		await state.submit({ ...input, email: 'different@example.com' }); expect(calls).toHaveLength(0); expect(state.termsAccepted).toBe(false);
		state.termsAccepted = true; state.reset(); expect(state.termsAccepted).toBe(false);
	});
	test('terms failures can be retried and an outdated version reloads unchecked', async () => {
		termsResponse = { data: null, error: { message: 'offline' } };
		const state = new PasswordlessPanelState(dependencies());
		await state.loadTerms('en'); await state.submit(input);
		expect(state.termsReady).toBe(false); expect(state.termsLoadError).toBe(true); expect(calls).toHaveLength(0);
		termsResponse = { data: publishedTerms(), error: null };
		await state.loadTerms('en'); state.termsAccepted = true;
		outcome = { data: null, error: { code: 'terms_version_changed', message: 'changed' } };
		termsResponse = { data: publishedTerms('v2'), error: null };
		await state.submit(input);
		expect(state.terms?.document?.version).toBe('v2'); expect(state.termsAccepted).toBe(false); expect(state.error).toBe('auth.termsChanged');
	});
	test('a malformed successful response cannot bypass acceptance', async () => {
		termsResponse = { data: {} as AuthTerms, error: null };
		const state = new PasswordlessPanelState(dependencies()); await state.loadTerms('en');
		await state.submit(input); expect(calls).toHaveLength(0); expect(state.termsLoadError).toBe(true);
	});
	test('stale locale responses cannot replace the latest document', async () => {
		const state = new PasswordlessPanelState(dependencies());
		let finish!: (value: typeof termsResponse) => void;
		readTerms = () => new Promise((resolve) => { finish = resolve; });
		const first = state.loadTerms('fr');
		readTerms = async () => ({ data: publishedTerms('new'), error: null });
		await state.loadTerms('en');
		finish({ data: publishedTerms('old'), error: null }); await first;
		expect(state.terms?.document?.version).toBe('new'); expect(state.termsLoading).toBe(false);
	});
	test('network retries retain the exact accepted version and request identity', async () => {
		termsResponse = { data: publishedTerms(), error: null };
		const state = new PasswordlessPanelState(dependencies());
		await state.loadTerms('en'); state.setIdentity(input.email); state.termsAccepted = true;
		outcome = { data: null, error: { code: 'network_error', message: 'offline' } };
		await state.submit(input); const first = calls[0]!.args[0];
		outcome = { data: primary(), error: null }; await state.retry(input.onComplete);
		expect(calls[1]!.args[0]).toEqual(first); expect(state.termsAccepted).toBe(true);
	});
});

test('discarding account verification clears transient secrets and recovery codes', () => {
	const state = new PasswordlessPanelState(dependencies());
	state.state = 'recovery_codes'; state.secret = 'synthetic-secret'; state.code = 'synthetic-code'; state.recoveryCodes = ['synthetic-recovery']; state.reauthenticationRequired = true;
	state.reset();
	expect(state.secret).toBe(''); expect(state.code).toBe(''); expect(state.recoveryCodes).toEqual([]); expect(state.reauthenticationRequired).toBe(false);
});

test('phone sign in excludes SMS even when discovery and the challenge advertise it', async () => {
	const state = new PasswordlessPanelState(dependencies());
	await state.loadTerms('en');
	await state.loadMethods(async () => ({
		data: { teacherCodesAvailable: false, publicAccountRegistration: false, methods: [{ key: 'phone', kind: 'phone', available: true, channels: ['whatsapp', 'sms'], defaultChannel: 'sms' }] },
		error: null,
	}));
	expect(state.eligiblePhoneMethods('+2250712345678')).toEqual(['whatsapp']);
	outcome = { data: { ...primary(), channel: 'whatsapp', actions: { resend: true, sms: true } }, error: null };
	await state.submit({ ...input, email: '+2250712345678' });
	expect(calls[0]?.args[0]).toMatchObject({ kind: 'phone', channel: 'whatsapp', value: '+2250712345678' });
	await state.resend('sms', input.onComplete);
	expect(calls).toHaveLength(1);
	state.now += 100;
	expect(state.canSwitch('sms')).toBe(false);
	await state.resend('sms', input.onComplete);
	expect(calls).toHaveLength(1);
});

test('email challenge enforces cooldown, replaces the challenge on resend and reports expiry', async () => {
	const state = new PasswordlessPanelState(dependencies());
	await state.loadTerms('en');
	await state.submit(input);
	expect(state.canResend).toBe(false);
	state.now += 100;
	expect(state.canResend).toBe(true);
	outcome = { data: primary('new'), error: null };
	await state.resend('resend', input.onComplete);
	expect(calls[1]).toMatchObject({ method: 'resendOtp', args: ['first', 'resend', expect.any(String)] });
	expect(state.challenge).toBe('new');
	outcome = { data: null, error: { code: 'challenge_expired', message: 'expired' } };
	state.code = '123456';
	await state.submit(input);
	expect(calls[2]?.args[0]).toBe('new');
	expect(state.error).toBe('auth.error.challengeExpired');
});
