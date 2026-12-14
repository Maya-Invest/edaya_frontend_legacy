import type { DirectoryPort, InvitationPort } from '../../lib/application/ports';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../../tests/support/store';
import { createInvitations } from '../../lib/application/invitations';
import { createSchoolsState } from './state.svelte';

type Invitation = Awaited<ReturnType<InvitationPort['issueCreationInvitation']>>;
const row: Invitation = {
	id: 'invite',
	email: 'owner@example.test',
	locale: 'en',
	revision: 4,
	status: 'pending',
	expiresAt: '2026-09-24T12:00:00Z',
	createdAt: '2026-09-17T12:00:00Z',
	createdBy: 'actor',
	admittedSubjectId: null,
	consumedBy: null,
	schoolId: null,
	delivery: 'sent',
	deliveryVersion: 1,
	deliveryFailure: null,
	outgoingOwner: null,
	retainOutgoingStaff: false,
	expired: false,
	onboardingCompleted: false,
};

async function setup(port: Partial<InvitationPort>) {
	const deps = await operator('PLATFORM_INVITATION_READ', 'PLATFORM_INVITATION_MANAGE');
	const invitations = createInvitations(fakePort<InvitationPort>({
		listCreationInvitations: async () => ({ items: [row] }),
		...port,
	}));
	const directory = fakePort<DirectoryPort>({});
	const store = mountStore(() => createSchoolsState({ ...deps, directory, invitations }));
	await settle();
	return store;
}

test('an invitation-only operator can retry the same issue without creating a duplicate', async () => {
	const calls: Parameters<InvitationPort['issueCreationInvitation']>[0][] = [];
	const pending = deferred<Invitation>();
	let lists = 0;
	const { state } = await setup({
		listCreationInvitations: async () => ({ items: ++lists === 1 ? [] : [row] }),
		issueCreationInvitation: async (payload) => {
			calls.push(payload);
			return calls.length === 1 ? pending.promise : row;
		},
	});
	expect(state.tab).toBe('invitations');
	expect(state.schools.allowed).toBe(false);
	expect(state.invitations.rows).toEqual([]);
	state.invite();
	state.email = row.email;
	state.locale = row.locale;
	const sending = state.save();
	await state.save();
	state.close();
	expect(state.editing).toBe('invite');
	expect(calls).toHaveLength(1);
	pending.reject(Object.assign(new Error('unavailable'), { body: { code: 'temporarily_unavailable' } }));
	await sending;
	expect(state.mutation.error).toBe('temporarily_unavailable');
	expect(state.email).toBe(row.email);
	expect(lists).toBe(1);
	await state.save();
	await settle();
	expect(calls).toHaveLength(2);
	expect(calls[0]).toEqual({ email: row.email, locale: 'en', requestId: expect.any(String) });
	expect(calls[1]).toEqual(calls[0]);
	expect(state.editing).toBe('');
	expect(state.invitations.rows).toEqual([row]);
	expect(lists).toBe(2);
});

test.each(['resend', 'revoke'] as const)('invitation %s uses the displayed revision and leaves a conflict open', async (action) => {
	const calls: Parameters<InvitationPort['actCreationInvitation']>[0][] = [];
	const { state } = await setup({
		actCreationInvitation: async (input) => {
			calls.push(input);
			throw Object.assign(new Error('Revision conflict'), { body: { code: 'revision_conflict' } });
		},
	});
	state.act(state.invitations.rows[0]!, action);
	await state.save();
	expect(calls).toEqual([{ id: row.id, revision: 4, action, requestId: expect.any(String) }]);
	expect(state.mutation.error).toBe('revision_conflict');
	expect(state.editing).toBe(action);
	state.close();
	expect(state.editing).toBe('');
	expect(state.invitations.rows).toEqual([row]);
});
