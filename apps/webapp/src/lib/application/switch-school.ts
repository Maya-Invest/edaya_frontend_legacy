import type { ActionGrantsSnapshot, StaffSchoolMembership } from '$lib/auth/types';

export interface SchoolSwitchPort {
	authSession: {
		schoolId: string | null;
		authUserId: string | null;
		staffMemberships: readonly StaffSchoolMembership[];
		selectStaffMembership: (membership: StaffSchoolMembership) => void;
		grants: ActionGrantsSnapshot | null;
	};
	academicContext: {
		years: readonly { schoolId: string; id: string }[];
		academicReady: boolean;
		yearId: string;
		setSchoolScope: (id: string) => void;
		setYear: (id: string) => void;
	};
	persistSelectedSchoolId: (userId: string | null, id: string) => void;
	resetBootstrapSession: () => void;
	resetAppShellBootstrap: () => void;
	invalidateAppShellBootstrapCache: () => void;
	invalidatePageQueryCache: () => void;
	configureBrowserSchoolClient: (options: { getYearId: () => string | undefined }) => void;
	bootstrapSession: () => Promise<{ session: unknown }>;
	bootstrapAppShell: () => Promise<void>;
	pathname: () => string | undefined;
	canAccessPath: (path: string, grants: ActionGrantsSnapshot | null, context: { schoolId: string }) => boolean;
	dashboard: (options: { replaceState: true; invalidateAll: true }) => Promise<void>;
	invalidateAll: () => Promise<void>;
}

export function createSchoolSwitch(ports: SchoolSwitchPort) {
	async function refreshRouteForActiveSchool(): Promise<void> {
		const pathname = ports.pathname();
		if (pathname === undefined) {
			return;
		}

		const allowed = ports.canAccessPath(pathname, ports.authSession.grants, {
			schoolId: ports.authSession.schoolId ?? '',
		});
		if (!allowed) {
			await ports.dashboard({ replaceState: true, invalidateAll: true });
			return;
		}

		await ports.invalidateAll();
	}

	return async function switchActiveSchool(schoolId: string, yearId?: string): Promise<void> {
		if (!schoolId || ports.authSession.schoolId === schoolId) {
			return;
		}

		const membership = ports.authSession.staffMemberships.find(entry => entry.schoolId === schoolId);
		if (!membership) {
			return;
		}

		ports.persistSelectedSchoolId(ports.authSession.authUserId, schoolId);
		ports.authSession.selectStaffMembership(membership);
		ports.academicContext.setSchoolScope(schoolId);
		ports.resetBootstrapSession();
		ports.resetAppShellBootstrap();
		ports.invalidateAppShellBootstrapCache();
		ports.invalidatePageQueryCache();
		ports.configureBrowserSchoolClient({
			getYearId: () => (ports.academicContext.academicReady ? ports.academicContext.yearId : undefined),
		});
		const { session } = await ports.bootstrapSession();
		if (!session)
			return;
		await ports.bootstrapAppShell();
		if (ports.authSession.schoolId !== schoolId)
			return;
		if (yearId && ports.academicContext.years.some(year => year.schoolId === schoolId && year.id === yearId))
			ports.academicContext.setYear(yearId);
		else if (yearId !== undefined && ports.academicContext.years.length === 0)
			ports.academicContext.setYear('');
		await refreshRouteForActiveSchool();
	};
}
