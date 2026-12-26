import type { SessionSnapshot } from '$lib/auth/types';
import { createEmptyDraft, saveDraft } from '$lib/onboarding/draft-storage';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { ONBOARDING_PATH, resolvePostAuthPath } from '$lib/auth/resolve-post-auth-paths';

function mockWebStorage() {
	function createStore() {
		const store = new Map<string, string>();
		return {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => {
				store.set(key, value);
			},
			removeItem: (key: string) => {
				store.delete(key);
			},
		};
	}

	Object.defineProperty(globalThis, 'sessionStorage', {
		configurable: true,
		value: createStore(),
	});
	Object.defineProperty(globalThis, 'localStorage', {
		configurable: true,
		value: createStore(),
	});
}

describe('resolvePostAuthPath', () => {
	beforeEach(() => {
		mockWebStorage();
	});

	afterEach(() => {
		Reflect.deleteProperty(globalThis, 'sessionStorage');
		Reflect.deleteProperty(globalThis, 'localStorage');
	});
	const session: SessionSnapshot = {
		kind: 'staff',
		actorId: 'st1',
		schoolId: 'sch1',
		assuranceLevel: 'verified',
		grants: [{ source: 'owner', permission: 'STUDENT_READ', scopes: [{ kind: 'school' }] }],
	};
	const entry = {
		session,
		pendingOnboarding: false,
		authUserId: 'user-1',
		sessionId: 'session-1',
		classEntry: {
			from: new URL('https://staff.example/classes/ci-6b/students?q=emma%20rose&tag=a&tag=b'),
			origin: 'https://staff.example',
			sessionId: 'session-1',
			authUserId: 'user-1',
			schoolId: 'sch1',
			actorId: 'st1',
		},
	};

	it('returns verified staff to the same class and preserves the original query', () => {
		expect(resolvePostAuthPath(entry)).toBe('/classes/ci-6b/students?q=emma%20rose&tag=a&tag=b');
	});

	it.each([
		'/classes/a/attendance/daily%3Aa%3A2026-01-01?period=one',
		'/classes/a/attendance/daily:a:2026-01-01',
		'/classes/a/students/student-1/profile?q=Noa#schooling',
	])('keeps the addressed class detail %s', (href) => {
		const from = new URL(href, entry.classEntry.origin);
		expect(resolvePostAuthPath({ ...entry, classEntry: { ...entry.classEntry, from } })).toBe(href);
	});

	it.each([
		'/classes/a/students/student-1/profile#other',
		'/classes/a/students#schooling',
	])('drops unrecognized class fragments from %s', (href) => {
		const from = new URL(href, entry.classEntry.origin);
		expect(resolvePostAuthPath({ ...entry, classEntry: { ...entry.classEntry, from } })).toBe(from.pathname);
	});

	it('leaves denial to the class route when the restored grants have changed', () => {
		expect(resolvePostAuthPath({ ...entry, session: { ...session, grants: [] } }))
			.toBe('/classes/ci-6b/students?q=emma%20rose&tag=a&tag=b');
	});

	it('drops the class destination after a session, account, actor or School change', () => {
		expect(resolvePostAuthPath({ ...entry, sessionId: 'replacement' })).toBe('/dashboard');
		expect(resolvePostAuthPath({ ...entry, authUserId: 'another-account' })).toBe('/dashboard');
		expect(resolvePostAuthPath({ ...entry, session: { ...session, actorId: 'another-actor' } })).toBe('/dashboard');
		expect(resolvePostAuthPath({ ...entry, session: { ...session, schoolId: 'another-school' } })).toBe('/dashboard');
		expect(resolvePostAuthPath({ ...entry, session: null })).toBe('/login');
	});

	it('keeps onboarding and portal destinations ahead of a class link', () => {
		expect(resolvePostAuthPath({ ...entry, pendingOnboarding: true })).toBe(ONBOARDING_PATH);
		expect(resolvePostAuthPath({ ...entry, onboardingStatusUnknown: true })).toBe('/dashboard');
		expect(resolvePostAuthPath({ ...entry, session: { ...session, kind: 'teacher' } })).toBe('/login');
		expect(resolvePostAuthPath({
			...entry,
			serverOnboardingStatus: {
				wizardCompleted: false,
				maxReachedStep: 2,
				schoolStepSubmitted: true,
				structureStepSubmitted: false,
			},
		})).toBe('/onboarding?step=2');
	});

	it.each([
		'//outside.example/classes/ci-6b/students',
		'/login?returnTo=/classes/ci-6b/students',
		'/classes/%2F%2Foutside.example/students',
		'/classes/ci-6b/../login',
		'/school/students',
	])('discards an external or invalid class destination %s', (href) => {
		const from = new URL(href, entry.classEntry.origin);
		expect(resolvePostAuthPath({ ...entry, classEntry: { ...entry.classEntry, from } })).toBe('/dashboard');
	});

	it('routes invited staff into the app instead of onboarding', () => {
		const authUserId = 'user-invited-staff';
		const draft = createEmptyDraft();
		draft.maxReachedStep = 2;
		saveDraft(authUserId, draft);

		const target = resolvePostAuthPath({
			session: {
				kind: 'staff',
				actorId: 'st1',
				schoolId: 'sch1',
				grants: [],
			} as never,
			pendingOnboarding: false,
			authUserId,
			serverOnboardingStatus: {
				wizardCompleted: true,
				maxReachedStep: 4,
				schoolStepSubmitted: true,
				structureStepSubmitted: true,
			},
		});

		expect(target).toBe('/dashboard');
	});

	it('routes unlinked accounts to onboarding', () => {
		expect(resolvePostAuthPath({ session: null, pendingOnboarding: true })).toBe('/onboarding?step=1');
	});

	it('ignores obsolete invitation links when resolving onboarding', () => {
		globalThis.localStorage.setItem('edaya:pending-invite-token', 'obsolete');
		expect(resolvePostAuthPath({ session: null, pendingOnboarding: true })).toBe(ONBOARDING_PATH);
	});

	it('routes linked accounts into the app shell', () => {
		const target = resolvePostAuthPath({
			session: {
				kind: 'staff',
				actorId: 'st1',
				schoolId: 'sch1',
				grants: [],
			} as never,
			pendingOnboarding: false,
			authUserId: 'user-complete',
		});

		const draft = createEmptyDraft();
		draft.wizardCompleted = true;
		saveDraft('user-complete', draft);

		expect(target.startsWith('/')).toBe(true);
		expect(target).not.toBe('/onboarding');
		expect(target).not.toBe('/login');
	});

	it('ignores leftover local drafts for linked staff without server wizard status', () => {
		const authUserId = 'user-leftover-draft';
		const draft = createEmptyDraft();
		draft.maxReachedStep = 2;
		saveDraft(authUserId, draft);

		const target = resolvePostAuthPath({
			session: {
				kind: 'staff',
				actorId: 'st1',
				schoolId: 'sch1',
				grants: [],
			} as never,
			pendingOnboarding: false,
			authUserId,
		});

		expect(target).toBe('/dashboard');
	});

	it('routes linked accounts back to onboarding when the server wizard is incomplete', () => {
		const authUserId = 'user-incomplete';
		const draft = createEmptyDraft();
		draft.maxReachedStep = 2;
		saveDraft(authUserId, draft);

		const target = resolvePostAuthPath({
			session: {
				kind: 'staff',
				actorId: 'st1',
				schoolId: 'sch1',
				grants: [],
			} as never,
			pendingOnboarding: false,
			authUserId,
			serverOnboardingStatus: {
				wizardCompleted: false,
				maxReachedStep: 2,
				schoolStepSubmitted: true,
				structureStepSubmitted: false,
			},
		});

		expect(target).toBe('/onboarding?step=2');
	});

	it('routes linked accounts into the app when backend onboarding is complete', () => {
		const target = resolvePostAuthPath({
			session: {
				kind: 'staff',
				actorId: 'st1',
				schoolId: 'sch1',
				grants: [],
			} as never,
			pendingOnboarding: false,
			authUserId: 'user-no-draft',
			serverOnboardingStatus: {
				wizardCompleted: true,
				maxReachedStep: 4,
				schoolStepSubmitted: true,
				structureStepSubmitted: true,
			},
		});

		expect(target).not.toBe('/onboarding');
		expect(target).not.toBe('/login');
	});

	it('falls back to login when there is no session and no pending onboarding', () => {
		expect(resolvePostAuthPath({ session: null, pendingOnboarding: false })).toBe('/login');
	});

	it('routes linked teachers to login (staff webapp gate)', () => {
		const target = resolvePostAuthPath({
			session: {
				kind: 'teacher',
				actorId: 'tch1',
				schoolId: 'sch1',
				grants: [],
			} as never,
			pendingOnboarding: false,
			authUserId: 'user-teacher',
		});

		expect(target).toBe('/login');
	});

	it('routes linked students to login (staff webapp gate)', () => {
		const target = resolvePostAuthPath({
			session: {
				kind: 'student',
				actorId: 'stu1',
				schoolId: 'sch1',
				grants: [],
			} as never,
			pendingOnboarding: false,
			authUserId: 'user-student',
		});

		expect(target).toBe('/login');
	});

	it('does not resume onboarding while staff status is unknown', () => {
		const target = resolvePostAuthPath({
			session: {
				kind: 'staff',
				actorId: 'st1',
				schoolId: 'sch1',
				grants: [],
			} as never,
			pendingOnboarding: false,
			authUserId: 'user-unknown',
			onboardingStatusUnknown: true,
			serverOnboardingStatus: {
				wizardCompleted: false,
				maxReachedStep: 2,
				schoolStepSubmitted: true,
				structureStepSubmitted: false,
			},
		});

		expect(target).toBe('/dashboard');
	});
});
