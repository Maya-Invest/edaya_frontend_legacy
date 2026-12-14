import type { components } from '$lib/api/schema';
import type { PermissionCatalogEntry } from '$lib/api/staff-permission-assignments-data';
import type { ClassSubjectInstructorSources, TeacherNameLookup } from '$lib/api/teacher-display';
import type { ClassAttendanceMode, ClassNode, StaffMember } from '$lib/types/school';
import type { ClassesRouteMutationOptions } from '../lib/classes-route-mutation';

type Schema = components['schemas'];
type StaffAssignment = Schema['StaffAssignment'];
type Command<K extends keyof Schema> = (input: Schema[K]) => Promise<unknown>;
type Homeroom = Pick<ClassSubjectInstructorSources, 'teachersRaw' | 'teacherAssignmentsRaw'>;

export interface ClassConfiguration {
	name: string;
	shortName?: string;
	capacity?: number | null;
	attendanceMode?: ClassAttendanceMode;
	homeroomStaffId?: string | null;
	successMessage?: string;
}

export interface ClassDirectory {
	readonly classes: ClassNode[];
	identity: () => string;
	navigate: (href: string) => void;
	staff: () => Promise<StaffMember[]>;
	teachers: () => Promise<TeacherNameLookup[]>;
	permissions: () => Promise<PermissionCatalogEntry[]>;
	assignments: (id: string) => Promise<StaffAssignment[] | null | undefined>;
	homeroom: (id: string, year: string) => Promise<Homeroom>;
	yearId: () => string;
	writes: ClassCommands;
}

export interface ClassCommands {
	scope: () => { schoolId: string; academicYearId: string };
	nextId: () => string;
	create: Command<'CreateClassGroupCommand'>;
	update: Command<'UpdateClassGroupConfigurationCommand'>;
	assignTeacher: Command<'AssignTeacherCommand'>;
	removeTeacher: Command<'RemoveTeacherAssignmentCommand'>;
	assignStaff: (input: StaffAssignment) => Promise<unknown>;
	removeStaff: Command<'RemoveStaffAssignmentCommand'>;
	refresh: (id: string) => Promise<unknown>;
	mutate: <T>(options: ClassesRouteMutationOptions<T>) => Promise<T | null>;
}

export function classConfiguration(port: ClassCommands, identity: () => string, refreshSlice: () => Promise<void>) {
	const pending = new Map<string, string>();

	async function save(key: string, input: ClassConfiguration, send: () => Promise<unknown>, classId: string) {
		const scope = identity();
		if (pending.get(key) === scope)
			return false;
		pending.set(key, scope);
		const current = () => identity() === scope;
		try {
			const result = await port.mutate({
				current,
				request: send,
				successMessage: input.successMessage,
				onSuccess: async () => {
					await port.refresh(classId);
					if (current())
						await refreshSlice();
				},
			});
			return current() && result !== null;
		}
		finally {
			if (pending.get(key) === scope)
				pending.delete(key);
		}
	}

	return {
		async create(input: ClassConfiguration & { gradeLevelId: string }) {
			const { schoolId, academicYearId } = port.scope();
			if (!schoolId || !academicYearId)
				return false;
			const id = port.nextId();
			return save('create', input, () => port.create({
				id,
				schoolId,
				academicYearId,
				gradeLevelId: input.gradeLevelId,
				name: input.name.trim(),
				shortName: input.shortName,
				capacity: input.capacity ?? null,
				attendanceMode: input.attendanceMode ?? 'session',
				homeroomStaffId: input.homeroomStaffId ?? null,
			}), id);
		},
		async update(input: ClassConfiguration & { classGroupId: string }, previous: ClassNode | undefined) {
			if (!previous || previous.id !== input.classGroupId)
				return false;
			return save(input.classGroupId, input, () => port.update({
				classGroupId: input.classGroupId,
				name: input.name.trim(),
				shortName: input.shortName,
				capacity: input.capacity !== undefined ? input.capacity : (previous.capacity ?? null),
				attendanceMode: input.attendanceMode ?? previous.attendanceMode,
				homeroomStaffId: input.homeroomStaffId !== undefined ? input.homeroomStaffId : (previous.homeroomStaffId ?? null),
			}), input.classGroupId);
		},
	};
}

export function homeroomAssignments(sources: Homeroom, id: string) {
	return sources.teacherAssignmentsRaw.filter(row => row.kind === 'homeroom' && row.classGroupId === id && row.status === 'active');
}

export async function replaceHomeroom(
	port: ClassCommands,
	existing: Schema['TeacherAssignment'][],
	input: { classGroupId: string; academicYearId: string; teacherId: string | null },
	current: () => boolean,
	onSuccess: () => Promise<void>,
) {
	const desired = input.teacherId?.trim() || null;
	const removals = existing.filter(row => row.teacherId !== desired);
	const add = desired && !existing.some(row => row.teacherId === desired);
	if (!removals.length && !add)
		return true;
	const result = await port.mutate({
		current,
		request: async () => {
			for (const row of removals) {
				if (!current())
					return false;
				await port.removeTeacher({ teacherAssignmentId: row.id });
			}
			if (desired && add && current()) {
				await port.assignTeacher({
					id: port.nextId(),
					teacherId: desired,
					academicYearId: input.academicYearId,
					kind: 'homeroom',
					classGroupId: input.classGroupId,
					classSubjectId: null,
					responsibility: null,
					startsAt: null,
					endsAt: null,
					status: 'active',
				});
			}
			return true;
		},
		onSuccess,
	});
	return current() && result === true;
}
