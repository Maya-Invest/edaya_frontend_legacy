import type { components } from '$lib/api/schema';
import type { Teacher } from '$lib/types/school';
import type { TeacherRouteMutationOptions } from '../lib/teacher-route-mutation';

type Schemas = components['schemas'];
type TeacherAssignment = Schemas['TeacherAssignment'];
type TeacherUnavailability = Schemas['TeacherUnavailability'];
type Command<T extends keyof Schemas> = (input: Schemas[T]) => Promise<unknown>;

export interface TeacherPort {
	creation: (profile?: Record<string, string>) => { id: string; requestId: string; identifier?: string };
	identity: (profile?: Record<string, string>) => Pick<Partial<Schemas['Teacher']>, 'identifier' | 'sourceFullName'>;
	schoolId: () => string;
	mutate: <T>(options: TeacherRouteMutationOptions<T>) => Promise<T | null>;
	register: Command<'RegisterTeacherCommand'>;
	update: Command<'UpdateTeacherProfileCommand'>;
	status: Command<'UpdateTeacherStatusCommand'>;
	remove: Command<'RemoveTeacherCommand'>;
	assign: (input: TeacherAssignment) => Promise<unknown>;
	unassign: Command<'RemoveTeacherAssignmentCommand'>;
	photo: typeof import('$lib/api/mutations/profile-photo.mutations').updateTeacherProfilePhotoMutation;
	invite: (input: { kind: 'teacher'; targetId: string; contactValue: string }) => Promise<unknown>;
	get: (id: string) => Promise<Schemas['Teacher']>;
	map: (raw: Schemas['Teacher']) => Teacher;
	saveRule: (rule: TeacherUnavailability) => Promise<TeacherUnavailability>;
	deleteRule: (id: string) => Promise<unknown>;
}

interface TeacherHost {
	teacherUnavailabilities: TeacherUnavailability[];
	findTeacher: (id: string) => Teacher | undefined;
	appendTeacher: (row: Teacher) => void;
	removeTeacher: (id: string) => void;
	mergeTeachers: (rows: Teacher[]) => void;
	patchTeacher: (id: string, patch: Partial<Teacher>) => void;
	upsertTeacherUnavailability: (row: TeacherUnavailability) => void;
	removeTeacherUnavailability: (id: string) => void;
}

export function createTeacherService(port: TeacherPort, state: TeacherHost, identity: () => string | null) {
	function teacherInitials(firstName: string, lastName: string): string {
		return `${firstName.trim()[0] ?? ''}${lastName.trim()[0] ?? ''}`;
	}

	function buildOptimisticTeacher(input: {
		id: string;
		profile?: Record<string, string>;
		firstName: string;
		lastName: string;
		identifier?: string;
		email?: string;
		phone?: string;
	}): Teacher {
		const email = input.email?.trim() ?? '';
		const phone = input.phone?.trim() ?? '';
		return {
			...port.identity(input.profile),
			id: input.id,
			firstName: input.firstName.trim(),
			lastName: input.lastName.trim(),
			name: `${input.firstName.trim()} ${input.lastName.trim()}`,
			initials: teacherInitials(input.firstName, input.lastName),
			photoUrl: null,
			email,
			phone,
			identifier: input.identifier?.trim() || null,
			isActive: true,
			subjectId: null,
		};
	}

	const registrations = new Map<string, Promise<string | null>>();

	function createTeacherOnPage(input: Parameters<typeof registerTeacher>[0]) {
		const key = JSON.stringify([identity(), input]);
		const pending = registrations.get(key);
		if (pending)
			return pending;
		const request = registerTeacher(input).finally(() => registrations.delete(key));
		registrations.set(key, request);
		return request;
	}

	async function registerTeacher(
		input: {
			firstName: string;
			profile?: Record<string, string>;
			lastName: string;
			identifier?: string;
			email?: string;
			phone?: string;
			sendAccountInvitation?: boolean;
			successMessage?: string;
		},
	): Promise<string | null> {
		const scope = identity();
		const current = () => scope !== null && scope === identity();
		const email = input.email?.trim() ?? '';
		const identifier = input.profile?.identifier?.trim() || input.identifier?.trim() || undefined;
		const creation = port.creation(input.profile);
		const id = creation.id;
		const optimistic = buildOptimisticTeacher({ id, ...input, identifier });

		const result = await port.mutate({
			current,
			request: () => port.register({
				...creation,
				id,
				schoolId: port.schoolId(),
				...port.identity(input.profile),
				firstName: input.firstName.trim(),
				lastName: input.lastName.trim(),
				...(identifier ? { identifier } : {}),
				email: email || null,
				phone: input.phone?.trim() || null,
				isActive: true,
			}),
			apply: () => {
				state.appendTeacher(optimistic);
			},
			rollback: () => {
				state.removeTeacher(id);
			},
			successMessage: input.successMessage,
			versionKeys: ['teachers'],
		});

		if (!result || !current()) {
			return null;
		}

		if (input.sendAccountInvitation && email) {
			await port.invite({
				kind: 'teacher',
				targetId: id,
				contactValue: email,
			});
		}

		return current() ? id : null;
	}

	async function updateTeacherProfileOnPage(
		input: {
			teacherId: string;
			profile?: Record<string, string>;
			firstName: string;
			lastName: string;
			email?: string;
			phone?: string;
			successMessage?: string;
		},
	): Promise<boolean> {
		const scope = identity();
		const current = () => scope !== null && scope === identity();
		const previous = state.findTeacher(input.teacherId);
		let existing: components['schemas']['Teacher'];
		try {
			existing = await port.get(input.teacherId);
		}
		catch {
			return false;
		}

		const patch = {
			...port.identity(input.profile),
			firstName: input.firstName.trim(),
			lastName: input.lastName.trim(),
			email: input.email?.trim() || null,
			phone: input.phone?.trim() || null,
		};

		const result = await port.mutate({
			current,
			request: () => port.update({
				teacherId: input.teacherId,
				...patch,
			}),
			apply: () => {
				state.patchTeacher(input.teacherId, port.map({ ...existing, ...patch }));
			},
			rollback: () => {
				if (previous) {
					state.patchTeacher(input.teacherId, previous);
				}
			},
			successMessage: input.successMessage,
			versionKeys: ['teachers'],
		});

		return result !== null;
	}

	async function updateTeacherStatusOnPage(
		input: {
			teacherId: string;
			isActive: boolean;
			successMessage?: string;
		},
	): Promise<boolean> {
		const scope = identity();
		const current = () => scope !== null && scope === identity();
		const previous = state.findTeacher(input.teacherId);

		const result = await port.mutate({
			current,
			request: () => port.status({
				teacherId: input.teacherId,
				isActive: input.isActive,
			}),
			apply: () => {
				state.patchTeacher(input.teacherId, { isActive: input.isActive });
			},
			rollback: () => {
				if (previous) {
					state.patchTeacher(input.teacherId, { isActive: previous.isActive });
				}
			},
			successMessage: input.successMessage,
			versionKeys: ['teachers'],
		});

		return result !== null;
	}

	async function updateTeacherProfilePhotoOnPage(
		input: {
			teacherId: string;
			file: File;
			successMessage?: string;
		},
	): Promise<boolean> {
		const scope = identity();
		const current = () => scope !== null && scope === identity();
		return port.photo({
			teacherId: input.teacherId,
			file: input.file,
			successMessage: input.successMessage,
			onSuccess: (photoUrl) => {
				if (current())
					state.patchTeacher(input.teacherId, { photoUrl });
			},
		});
	}

	async function deleteTeacherOnPage(
		teacherId: string,
		options?: { successMessage?: string },
	): Promise<boolean> {
		const scope = identity();
		const current = () => scope !== null && scope === identity();
		const previous = state.findTeacher(teacherId);

		const result = await port.mutate({
			current,
			request: () => port.remove({ teacherId }),
			apply: () => {
				state.removeTeacher(teacherId);
			},
			rollback: () => {
				if (previous) {
					state.mergeTeachers([previous]);
				}
			},
			successMessage: options?.successMessage,
			versionKeys: ['teachers'],
		});

		return result !== null;
	}

	async function saveTeacherAssignmentOnPage(
		input: {
			assignment: TeacherAssignment;
			successMessage?: string;
		},
	): Promise<boolean> {
		const scope = identity();
		const current = () => scope !== null && scope === identity();

		const result = await port.mutate({
			current,
			request: () => port.assign(input.assignment),
			successMessage: input.successMessage,
			versionKeys: ['teachers'],
		});

		return result !== null;
	}

	async function deleteTeacherAssignmentOnPage(
		input: {
			id: string;
			teacherId: string;
			successMessage?: string;
		},
	): Promise<boolean> {
		const scope = identity();
		const current = () => scope !== null && scope === identity();

		const result = await port.mutate({
			current,
			request: () => port.unassign({ teacherAssignmentId: input.id }),
			successMessage: input.successMessage,
			versionKeys: ['teachers'],
		});

		return result !== null;
	}

	async function saveTeacherUnavailabilityOnPage(
		input: { rule: TeacherUnavailability; successMessage?: string },
	): Promise<boolean> {
		const scope = identity();
		const current = () => scope !== null && scope === identity();
		const previous = state.teacherUnavailabilities.find(row => row.id === input.rule.id);
		const result = await port.mutate({
			current,
			request: () => port.saveRule(input.rule),
			apply: () => state.upsertTeacherUnavailability(input.rule),
			rollback: () => previous
				? state.upsertTeacherUnavailability(previous)
				: state.removeTeacherUnavailability(input.rule.id),
			onSuccess: saved => state.upsertTeacherUnavailability(saved),
			successMessage: input.successMessage,
			versionKeys: ['teacherUnavailabilities', 'planning'],
		});
		return result !== null;
	}

	async function deleteTeacherUnavailabilityOnPage(
		input: { id: string; successMessage?: string },
	): Promise<boolean> {
		const scope = identity();
		const current = () => scope !== null && scope === identity();
		const previous = state.teacherUnavailabilities.find(row => row.id === input.id);
		const result = await port.mutate({
			current,
			request: () => port.deleteRule(input.id),
			apply: () => state.removeTeacherUnavailability(input.id),
			rollback: () => {
				if (previous)
					state.upsertTeacherUnavailability(previous);
			},
			successMessage: input.successMessage,
			versionKeys: ['teacherUnavailabilities', 'planning'],
		});
		return result !== null;
	}

	return {
		createTeacherOnPage,
		updateTeacherProfileOnPage,
		updateTeacherStatusOnPage,
		updateTeacherProfilePhotoOnPage,
		deleteTeacherOnPage,
		saveTeacherAssignmentOnPage,
		deleteTeacherAssignmentOnPage,
		saveTeacherUnavailabilityOnPage,
		deleteTeacherUnavailabilityOnPage,
	};
}
