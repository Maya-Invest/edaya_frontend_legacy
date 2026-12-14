import type { StaffSchoolMembership } from '$lib/auth/types';
import { createSchoolSwitch } from '$lib/application/switch-school';
import { persistSelectedSchoolId } from '$lib/auth/school-membership';
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

const schoolA: StaffSchoolMembership = {
	kind: 'staff',
	actorId: 'st-a',
	schoolId: 'school-a',
	schoolName: 'Lycée A',
	schoolShortName: 'A',
};
const schoolB: StaffSchoolMembership = {
	kind: 'staff',
	actorId: 'st-b',
	schoolId: 'school-b',
	schoolName: 'Lycée B',
	schoolShortName: 'B',
};

const setSchoolScope = mock((_schoolId: string) => {});
const setYear = mock((_yearId: string) => {});
const catalog = [{ schoolId: schoolB.schoolId, id: 'destination-year' }];
const authSession = {
	grants: null,
	schoolId: 'school-a' as string | null,
	authUserId: 'user-1' as string | null,
	userId: 'st-a' as string | null,
	sessionKind: 'staff' as string | null,
	staffMemberships: [schoolA, schoolB],
	selectStaffMembership: mock((membership: StaffSchoolMembership) => {
		authSession.schoolId = membership.schoolId;
		authSession.userId = membership.actorId;
		authSession.sessionKind = 'staff';
	}),
};
const bootstrapAppShell = mock(async () => {});
const resetAppShellBootstrap = mock(() => {});
const invalidateAppShellBootstrapCache = mock(() => {});
const bootstrapSession = mock(async () => ({ session: { schoolId: schoolB.schoolId } }));
const resetBootstrapSession = mock(() => {});
const invalidatePageQueryCache = mock(() => {});
const canAccessPath = mock(() => true);
const appGoto = mock(async (_path: string, _options: object) => {});
const invalidateAll = mock(async () => {});
const switchActiveSchool = createSchoolSwitch({
	authSession, persistSelectedSchoolId, bootstrapSession, resetBootstrapSession, invalidatePageQueryCache,
	bootstrapAppShell, resetAppShellBootstrap, invalidateAppShellBootstrapCache,
	academicContext: { academicReady: false, yearId: '', years: catalog, setYear, setSchoolScope },
	configureBrowserSchoolClient: () => {},
	pathname: () => '/school/students',
	canAccessPath,
	dashboard: options => appGoto('/dashboard', options),
	invalidateAll,
});

function mockSessionStorage() {
	const store = new Map<string, string>();
	Object.defineProperty(globalThis, 'sessionStorage', {
		configurable: true,
		value: {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => {
				store.set(key, value);
			},
			removeItem: (key: string) => {
				store.delete(key);
			},
		},
	});
}

describe('switchActiveSchool', () => {
	beforeEach(() => {
		mockSessionStorage();
		authSession.schoolId = 'school-a';
		authSession.authUserId = 'user-1';
		authSession.userId = 'st-a';
		authSession.sessionKind = 'staff';
		authSession.staffMemberships = [schoolA, schoolB];
		authSession.selectStaffMembership.mockClear();
		setSchoolScope.mockClear();
		setYear.mockClear();
		bootstrapAppShell.mockClear();
		resetAppShellBootstrap.mockClear();
		invalidateAppShellBootstrapCache.mockClear();
		for (const call of [bootstrapSession, resetBootstrapSession, invalidatePageQueryCache, appGoto, invalidateAll]) call.mockClear();
		canAccessPath.mockImplementation(() => true);
	});

	afterEach(() => {
		Reflect.deleteProperty(globalThis, 'sessionStorage');
	});

	it('is a no-op when the school is already active', async () => {
		await switchActiveSchool('school-a');
		expect(authSession.selectStaffMembership).not.toHaveBeenCalled();
		expect(bootstrapSession).not.toHaveBeenCalled();
	});

	it('persists the membership, refreshes grants and the shell, and keeps an allowed route', async () => {
		await switchActiveSchool('school-b');

		expect(sessionStorage.getItem('edaya:schoolId:user-1')).toBe('school-b');
		expect(authSession.selectStaffMembership).toHaveBeenCalledWith(schoolB);
		expect(setSchoolScope).toHaveBeenCalledWith('school-b');
		expect(resetBootstrapSession).toHaveBeenCalled();
		expect(resetAppShellBootstrap).toHaveBeenCalled();
		expect(invalidateAppShellBootstrapCache).toHaveBeenCalled();
		expect(invalidatePageQueryCache).toHaveBeenCalled();
		expect(bootstrapSession).toHaveBeenCalledWith();
		expect(bootstrapAppShell).toHaveBeenCalled();
		expect(invalidateAll).toHaveBeenCalled();
		expect(appGoto).not.toHaveBeenCalled();
	});

	it('applies the chosen year from the destination catalog', async () => {
		await switchActiveSchool(schoolB.schoolId, 'destination-year');
		expect(setYear).toHaveBeenCalledWith('destination-year');
	});

	it('keeps the destination shell default when a previewed year is no longer available', async () => {
		await switchActiveSchool(schoolB.schoolId, 'removed-year');
		expect(setYear).not.toHaveBeenCalled();
	});

	it('sends the staff to dashboard when the current path is not allowed in the new school', async () => {
		canAccessPath.mockImplementation(() => false);
		await switchActiveSchool('school-b');
		expect(appGoto).toHaveBeenCalledWith('/dashboard', { replaceState: true, invalidateAll: true });
		expect(invalidateAll).not.toHaveBeenCalled();
	});
});
