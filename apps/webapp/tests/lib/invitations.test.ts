import type { InvitationClaimPort } from '../../src/lib/application/invitation';
import { testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { createClaimService, creationToResume, openInvitationWorkspace } from '../../src/lib/application/invitation';

test('claim retries and MFA keep the review identity and only submit applicable fields', async () => {
	const calls: Parameters<InvitationClaimPort['completeInvitationClaim']>[0][] = [];
	const claims = createClaimService({
		verifyInvitationClaim: async ({ token }) => ({
			action: 'register', claim: token, expiresAt: 100, kind: 'school-creation', schoolName: '', maskedContact: '',
		}),
		completeInvitationClaim: async (input) => {
			calls.push(input);
			return { kind: 'school-creation', state: input.authenticatorCode ? 'accepted' : 'enrollment_required' };
		},
	}, testClock().id);
	const first = await claims.verify('first');
	const document = { version: 'v1', locale: 'fr' } as const;
	expect((await first.complete('register', document)).state).toBe('enrollment_required');
	expect((await first.complete('register', document, 'code')).state).toBe('accepted');
	const second = await claims.verify('second');
	await second.complete('accept', document);
	expect(calls[0]).toEqual({ requestId: calls[1]?.requestId, claim: 'first', termsAcceptance: { ...document, accepted: true } });
	expect(calls[2]).toEqual({ requestId: expect.any(String), claim: 'second' });
	expect(calls[2]?.requestId).not.toBe(calls[0]?.requestId);
});

test('both missing and null school ids lead to onboarding, an existing school resumes its workspace', () => {
	const accepted = { kind: 'school-creation', state: 'accepted', creationInvitationId: 'invite' } as const;
	expect(creationToResume(accepted)).toBe('invite');
	expect(creationToResume({ ...accepted, schoolId: null })).toBe('invite');
	expect(creationToResume({ ...accepted, schoolId: 's' })).toBeUndefined();
	expect(creationToResume({ ...accepted, kind: 'school-ownership' })).toBeUndefined();
});

test('invitation admission resumes creation in order and abandons a closed page before session reset', async () => {
	const calls: string[] = [];
	const admission = {
		prepare: async (id: string) => { calls.push(id); },
		resetOnboarding: () => { calls.push('onboarding'); },
		resetSession: () => { calls.push('session'); },
		signIn: async (id?: string) => { calls.push(id ?? 'new'); return true; },
	};
	const result = { kind: 'school-creation', state: 'accepted', creationInvitationId: 'invitation' } as const;
	let active = true;
	const pending = openInvitationWorkspace(result, admission, () => active);
	active = false;
	expect(await pending).toBe(false);
	expect(calls.splice(0)).toEqual(['invitation']);
	expect(await openInvitationWorkspace(result, admission, () => true)).toBe(true);
	expect(calls.splice(0)).toEqual(['invitation', 'onboarding', 'session', 'new']);
	expect(await openInvitationWorkspace({ ...result, schoolId: 'school' }, admission, () => true)).toBe(true);
	expect(calls).toEqual(['session', 'school']);
});
