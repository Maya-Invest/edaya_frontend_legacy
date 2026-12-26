import { createSessionBootstrap, type SessionBootstrapPort } from '$lib/application/session-bootstrap';
import { deferred, fakePort } from '@edaya/web-testing';
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { ApiError } from '@maya-invest/edaya-api-client';

const profiles = mock(async () => ({ profiles: [] as unknown[] }));
const effectiveGrants = mock(async () => ({
	kind: 'staff',
	actorId: 'st1',
	schoolId: 'sch1',
	assuranceLevel: 'verified',
	grants: [{ source: 'owner' }],
}));

const authSession = {
	isLoggedIn: false,
	ready: true,
	staffMemberships: [] as unknown[],
	schoolId: null as string | null,
	sessionKind: null as string | null,
	userId: null as string | null,
	needsOnboarding: false,
	serverOnboardingStatus: null as unknown,
	markLoading() {
		this.ready = false;
	},
	markReady() {
		this.ready = true;
	},
	clear: mock(() => {
		authSession.isLoggedIn = false;
		authSession.staffMemberships = [];
		authSession.needsOnboarding = false;
	}),
	setAuthAccountOnly: mock(() => {}),
	setStaffMemberships: mock((memberships: unknown[]) => {
		authSession.staffMemberships = memberships;
	}),
	selectStaffMembership: mock((membership: { schoolId: string; actorId: string }) => {
		authSession.sessionKind = 'staff';
		authSession.schoolId = membership.schoolId;
		authSession.userId = membership.actorId;
		authSession.needsOnboarding = false;
	}),
	setPendingOnboarding: mock(() => {
		authSession.needsOnboarding = true;
		authSession.isLoggedIn = false;
	}),
	setFromServer: mock((session: { actorId: string; schoolId: string; kind: string } | null) => {
		if (!session) {
			authSession.isLoggedIn = false;
			return;
		}
		authSession.isLoggedIn = true;
		authSession.needsOnboarding = false;
		authSession.sessionKind = session.kind;
		authSession.schoolId = session.schoolId;
		authSession.userId = session.actorId;
	}),
	setServerOnboardingStatus: mock((status: unknown) => {
		authSession.serverOnboardingStatus = status;
	}),
	setOnboardingStatusUnknown: mock(() => {}),
};

let getSessionImpl: () => Promise<{ data: { session: unknown; user: unknown } }> = async () => ({
	data: { session: { id: 's1' }, user: { id: 'user-1', email: 'staff@school.edu' } },
});

const { bootstrapSession, resetBootstrapSession } = createSessionBootstrap(fakePort<SessionBootstrapPort>({
	authSession: authSession as SessionBootstrapPort['authSession'],
	getSession: () => getSessionImpl() as ReturnType<SessionBootstrapPort['getSession']>,
	restoreAccount: () => getSessionImpl() as ReturnType<SessionBootstrapPort['getSession']>,
	profiles: profiles as SessionBootstrapPort['profiles'],
	effectiveGrants: async () => await effectiveGrants() as Awaited<ReturnType<SessionBootstrapPort['effectiveGrants']>>,
	status: error => error instanceof ApiError ? error.status : undefined,
	navigationStep: () => {},
	loadDraft: () => null,
	pickStaffMembership: rows => rows[0] ?? null,
	readPersistedSchoolId: id => sessionStorage.getItem(`edaya:schoolId:${id}`),
	staffMembershipsFromProfiles: rows => (rows ?? []).filter(row => row.kind === 'staff') as import('$lib/auth/types').StaffSchoolMembership[],
	persistSelectedSchoolId: () => {},
	setSchoolScope: () => {},
	fetchSessionStaffProfile: async () => ({ profile: { subjectId: 'user-1', name: 'Staff' }, notificationEmail: null, notificationPhone: null }) as Awaited<ReturnType<SessionBootstrapPort['fetchSessionStaffProfile']>>,
	fetchServerOnboardingAccountStatus: async () => ({ wizardCompleted: true, maxReachedStep: 4, schoolStepSubmitted: true, structureStepSubmitted: true }),
	mergeServerOnboardingStatus: (_, status) => status,
	isOnboardingSummaryHold: () => false,
	persistServerOnboardingStatusToDraft: () => {},
	fetchGuardianNotificationSettings: async () => { throw new Error('Unavailable'); },
}));

describe('bootstrapSession linked-staff routing', () => {
	beforeEach(() => {
		resetBootstrapSession();
		authSession.isLoggedIn = false;
		authSession.ready = true;
		authSession.needsOnboarding = false;
		authSession.staffMemberships = [];
		authSession.schoolId = null;
		authSession.sessionKind = null;
		authSession.userId = null;
		authSession.clear.mockClear();
		authSession.setPendingOnboarding.mockClear();
		authSession.setStaffMemberships.mockClear();
		authSession.selectStaffMembership.mockClear();
		authSession.setFromServer.mockClear();
		profiles.mockClear();
		effectiveGrants.mockClear();
		profiles.mockImplementation(async () => ({ profiles: [] }));
		effectiveGrants.mockImplementation(async () => ({
			kind: 'staff',
			actorId: 'st1',
			schoolId: 'sch1',
			assuranceLevel: 'verified',
			grants: [{ source: 'owner' }],
		}));
		getSessionImpl = async () => ({
			data: { session: { id: 's1' }, user: { id: 'user-1', email: 'staff@school.edu' } },
		});
		Object.defineProperty(globalThis, 'sessionStorage', {
			configurable: true,
			value: {
				store: new Map<string, string>(),
				getItem(key: string) {
					return this.store.get(key) ?? null;
				},
				setItem(key: string, value: string) {
					this.store.set(key, value);
				},
				removeItem(key: string) {
					this.store.delete(key);
				},
			},
		});
	});

	afterEach(() => {
		resetBootstrapSession();
		Reflect.deleteProperty(globalThis, 'sessionStorage');
	});

	it('sends invited staff to the school session instead of onboarding', async () => {
		profiles.mockImplementation(async () => ({
			profiles: [{
				kind: 'staff',
				actorId: 'st1',
				schoolId: 'sch1',
				schoolName: 'Cocody',
				schoolShortName: 'Cocody',
			}],
		}));

		const result = await bootstrapSession();
		expect(result.pendingOnboarding).toBe(false);
		expect(result.session?.kind).toBe('staff');
		expect(authSession.setPendingOnboarding).not.toHaveBeenCalled();
		expect(authSession.selectStaffMembership).toHaveBeenCalledWith(expect.objectContaining({
			schoolId: 'sch1',
			actorId: 'st1',
		}));
		expect(effectiveGrants).toHaveBeenCalled();
	});

	it('abandons an interrupted login before selecting a School and allows the next bootstrap', async () => {
		const pending = deferred<{ profiles: unknown[] }>();
		const started = deferred<void>();
		profiles.mockImplementation(async () => {
			started.resolve();
			return pending.promise;
		});
		const login = new AbortController();
		const first = bootstrapSession({ signal: login.signal });
		await started.promise;
		login.abort();
		pending.resolve({ profiles: [{ kind: 'staff', actorId: 'st1', schoolId: 'sch1' }] });
		expect((await first).session).toBeNull();
		expect(authSession.selectStaffMembership).not.toHaveBeenCalled();
		expect(effectiveGrants).not.toHaveBeenCalled();
		expect(authSession.ready).toBe(true);
		expect((await bootstrapSession()).session?.schoolId).toBe('sch1');
	});

	it('does not reopen a class in the only remaining School after the saved membership is lost', async () => {
		profiles.mockImplementation(async () => ({
			profiles: [{ kind: 'staff', actorId: 'st1', schoolId: 'sch1' }],
		}));
		sessionStorage.setItem('edaya:schoolId:user-1', 'revoked-school');
		const fallback = await bootstrapSession();
		expect(fallback.session?.schoolId).toBe('sch1');
		expect(fallback.staffEntry).toBeUndefined();

		resetBootstrapSession();
		sessionStorage.removeItem('edaya:schoolId:user-1');
		expect((await bootstrapSession()).staffEntry?.schoolId).toBe('sch1');
	});

	it('allows class entry for the saved School but not an automatically chosen fallback', async () => {
		profiles.mockImplementation(async () => ({
			profiles: [
				{ kind: 'staff', actorId: 'st1', schoolId: 'sch1' },
				{ kind: 'staff', actorId: 'st2', schoolId: 'sch2' },
			],
		}));

		const fallback = await bootstrapSession();
		expect(fallback.session?.schoolId).toBe('sch1');
		expect(fallback.staffEntry).toBeUndefined();

		resetBootstrapSession();
		sessionStorage.setItem('edaya:schoolId:user-1', 'sch1');
		const restored = await bootstrapSession();
		expect(restored.staffEntry).toEqual({
			sessionId: 's1',
			authUserId: 'user-1',
			schoolId: 'sch1',
			actorId: 'st1',
		});
	});

	it('does not set pendingOnboarding for dual-kind staff', async () => {
		profiles.mockImplementation(async () => ({
			profiles: [
				{
					kind: 'staff',
					actorId: 'st1',
					schoolId: 'sch1',
					schoolName: 'Cocody',
					schoolShortName: 'Cocody',
				},
				{
					kind: 'teacher',
					actorId: 't1',
					schoolId: 'sch1',
					schoolName: 'Cocody',
					schoolShortName: 'Cocody',
				},
			],
		}));

		const result = await bootstrapSession();
		expect(result.pendingOnboarding).toBe(false);
		expect(authSession.setPendingOnboarding).not.toHaveBeenCalled();
		expect(authSession.selectStaffMembership).toHaveBeenCalled();
	});

	it('does not map grants 401 to onboarding when staff memberships exist', async () => {
		profiles.mockImplementation(async () => ({
			profiles: [{
				kind: 'staff',
				actorId: 'st1',
				schoolId: 'sch1',
				schoolName: 'Cocody',
				schoolShortName: 'Cocody',
			}],
		}));
		effectiveGrants.mockImplementation(async () => {
			throw new ApiError(401, { message: 'Unauthorized' });
		});

		const result = await bootstrapSession();
		expect(result.pendingOnboarding).toBe(false);
		expect(authSession.setPendingOnboarding).not.toHaveBeenCalled();
	});

	it('does not send portal-only identities to onboarding', async () => {
		profiles.mockImplementation(async () => ({
			profiles: [{
				kind: 'teacher',
				actorId: 't1',
				schoolId: 'sch1',
				schoolName: 'Cocody',
				schoolShortName: 'Cocody',
			}],
		}));
		effectiveGrants.mockImplementation(async () => ({
			kind: 'teacher',
			actorId: 't1',
			schoolId: 'sch1',
			assuranceLevel: 'verified',
			grants: [],
		}));

		const result = await bootstrapSession();
		expect(result.pendingOnboarding).toBe(false);
		expect(authSession.setPendingOnboarding).not.toHaveBeenCalled();
		expect(authSession.selectStaffMembership).not.toHaveBeenCalled();
	});

	it('sets pendingOnboarding only when there are no school identities', async () => {
		profiles.mockImplementation(async () => ({ profiles: [] }));
		effectiveGrants.mockImplementation(async () => {
			throw new ApiError(401, { message: 'Unauthorized' });
		});

		const result = await bootstrapSession();
		expect(result.pendingOnboarding).toBe(true);
		expect(authSession.setPendingOnboarding).toHaveBeenCalled();
	});
});
