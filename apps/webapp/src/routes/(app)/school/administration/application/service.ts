import type { components } from '$lib/api/schema';
import type { StaffSchoolMembership } from '$lib/auth/types';

export type SchoolView = 'preferences' | 'ownership' | 'support';

type Schema = components['schemas'];
type Action<K extends string> = (input: Schema[`${K}Request` & keyof Schema]) => Promise<Schema[`${K}Response` & keyof Schema]>;

interface SchoolAdministrationPort {
	schoolPreferences: Action<'SchoolPreferences'>;
	updateSchoolPreferences: Action<'UpdateSchoolPreferences'>;
	listOwnershipTransfers: Action<'ListOwnershipTransfers'>;
	startOwnershipTransfer: Action<'StartOwnershipTransfer'>;
	actOwnershipTransfer: Action<'ActOwnershipTransfer'>;
	schoolSupportContext: Action<'SchoolSupportContext'>;
	schoolSupportCases: Action<'SchoolSupportCases'>;
	schoolSupportGrants: Action<'SchoolSupportGrants'>;
	createSchoolSupportCase: Action<'CreateSchoolSupportCase'>;
	replySchoolSupportCase: Action<'ReplySchoolSupportCase'>;
	decideSchoolSupportGrant: Action<'DecideSchoolSupportGrant'>;
}

export interface SchoolPorts {
	profiles: () => Promise<Schema['AuthorizationProfilesResponse']>;
	forSchool: (membership?: StaffSchoolMembership) => SchoolAdministrationPort;
	mutate: (request: () => Promise<unknown>) => Promise<unknown>;
	id: () => string;
}

export function createSchoolAdministration(ports: SchoolPorts) {
	return {
		id: ports.id,
		profiles: ports.profiles,
		async load(membership: StaffSchoolMembership | undefined, view: SchoolView, offset: number, signal: AbortSignal, schoolId: string) {
			const school = ports.forSchool(membership);
			const context = await school.schoolSupportContext({});
			signal.throwIfAborted();
			if (context.schoolId !== schoolId)
				throw new Error('School context changed');
			const page = { limit: 25, offset };
			if (view === 'preferences' && context.active) {
				const preferences = await school.schoolPreferences({});
				if (preferences.effective.schoolId !== schoolId)
					throw new Error('Preferences school changed');
				return { context, preferences };
			}
			if (view === 'ownership' && context.active && context.isOwner) {
				const { items } = await school.listOwnershipTransfers({});
				if (items.some(item => item.schoolId !== schoolId))
					throw new Error('Transfer school changed');
				return { context, transfers: items };
			}
			if (view === 'support') {
				const [cases, grants] = await Promise.all([school.schoolSupportCases(page), school.schoolSupportGrants(page)]);
				return { context, cases: cases.items, grants: grants.items };
			}
			return { context };
		},
		save(membership: StaffSchoolMembership | undefined, request: (port: SchoolAdministrationPort) => Promise<unknown>) {
			const school = ports.forSchool(membership);
			return ports.mutate(() => request(school));
		},
	};
}
