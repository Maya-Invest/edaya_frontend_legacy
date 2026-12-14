import { expect, test } from 'bun:test';

const { AuthSession } = await import('../../src/lib/auth/session-store.svelte');

test('schools and accounts clear incompatible caches without sharing grants or logout state', async () => {
	const events: string[] = [];
	const effects = {
		browser: true, schools: () => [],
		clearDirectory: () => events.push('directory'),
		clearTokens: () => events.push('token'),
		endAccount: (id: string | null) => events.push('end-' + id),
		signOut: async () => { throw new Error('offline'); },
	};
	const a = new AuthSession(effects);
	const b = new AuthSession(effects);
	const staff = { actorId: 'staff', kind: 'staff', schoolId: 'a', assuranceLevel: 'verified', grants: [] } as const;
	a.setFromServer({ ...staff, grants: [] }, { authUserId: 'owner' });
	expect(a.isLoggedIn).toBe(true);
	expect(b.isLoggedIn).toBe(false);
	events.length = 0;
	a.setFromServer({ ...staff, schoolId: 'b', grants: [] }, { authUserId: 'owner' });
	expect(events).toEqual(['directory']);
	a.setPendingOnboarding({ authUserId: 'other', loginEmail: null });
	expect(a.isLoggedIn).toBe(false);
	expect(a.schoolId).toBeNull();
	expect(events).toContain('token');
	await a.logout();
	expect(events).toContain('end-other');
	expect(a.ready).toBe(true);
	expect(a.hasAuthAccount).toBe(false);
	b.setFromServer({ ...staff, grants: [] }, { authUserId: 'another' });
	b.ready = true;
	events.length = 0;
	b.dispose();
	expect(events).toEqual(['directory', 'token']);
	expect(b.isLoggedIn).toBe(false);
	expect(b.hasAuthAccount).toBe(false);
	expect(b.ready).toBe(false);
	expect(a.ready).toBe(true);
});
