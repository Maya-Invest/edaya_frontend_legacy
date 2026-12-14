import type { StaffMember, Student } from '$lib/types/school';

export interface PickerScope {
	schoolId: string;
	academicYearId: string;
	identity: string;
}

export interface PickerPort<T> {
	scope: () => PickerScope;
	read: (scope: PickerScope) => Promise<T[]>;
}

export type StaffPickerPort = PickerPort<StaffMember>;
export type StudentPickerPort = PickerPort<Student>;
