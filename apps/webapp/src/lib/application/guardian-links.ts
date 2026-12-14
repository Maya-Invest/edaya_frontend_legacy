import type { components } from '$lib/api/schema';
import type { Guardian } from '$lib/types/school';

type Schemas = components['schemas'];
export type GuardianRelationshipFields = Omit<Schemas['UpdateGuardianStudentLinkCommand'], 'guardianId' | 'studentId'>;
export type GuardianLink = Schemas['GuardianStudentLink'];

export interface GuardianPickerPort {
	scope: () => string;
	schoolId: () => string;
	list: (schoolId: string) => Promise<Guardian[]>;
}
export interface RelationshipPort {
	links: (studentId: string) => Promise<GuardianLink[]>;
	update: (input: Schemas['UpdateGuardianStudentLinkCommand']) => Promise<GuardianLink | null>;
	link: (input: Schemas['LinkGuardianToStudentCommand']) => Promise<GuardianLink | null>;
}

export function createRelationshipService(port: RelationshipPort) {
	return {
		async takenPriorities(studentId: string, excludeGuardianId?: string): Promise<number[]> {
			if (!studentId)
				return [];
			const rows = await port.links(studentId);
			return rows.flatMap(row => row.guardianId !== excludeGuardianId && typeof row.emergencyContactPriority === 'number' ? [row.emergencyContactPriority] : []);
		},
		save(guardianId: string, studentId: string, fields: GuardianRelationshipFields, existing?: GuardianLink) {
			return existing
				? port.update({ guardianId, studentId, ...fields })
				: port.link({ id: `gl-${guardianId}-${studentId}`, guardianId, studentId, ...fields });
		},
	};
}
