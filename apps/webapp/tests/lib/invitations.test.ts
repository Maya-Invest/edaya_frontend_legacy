import type { InvitationClaimPort } from '../../src/lib/application/invitation';
import { testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { createClaimService, creationToResume } from '../../src/lib/application/invitation';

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
