import type { UserScopeSelection } from '$lib/api/grant-scopes';
import type { components } from '$lib/api/schema';
import type { StaffPermissionAssignmentView } from '$lib/api/staff-permission-assignments-data';
import type { StaffMemberProfileRolePatch, StaffProfileRole } from '$lib/staff/staff-profile-roles';
import type { StaffMember } from '$lib/types/school';
import type { StaffRouteMutationOptions } from '../lib/staff-route-mutation';

type Schema = components['schemas'];
type StaffPermissionAssignmentConfigCommand = Schema['StaffPermissionAssignmentConfigCommand'];
type Command<K extends keyof Schema, R = unknown> = (input: Schema[K]) => Promise<R>;

export interface StaffPort {
	creation: (profile?: Record<string, string>) => { id: string; requestId: string; identifier?: string };
	schoolId: () => string;
	mutate: <T>(options: StaffRouteMutationOptions<T>) => Promise<T | null>;
	register: Command<'RegisterStaffMemberCommand'>;
	update: Command<'UpdateStaffMemberProfileCommand'>;
	status: Command<'UpdateStaffMemberStatusCommand'>;
	remove: Command<'RemoveStaffMemberCommand'>;
	assign: Command<'StaffPermissionAssignmentConfigCommand'>;
	unassign: Command<'RemoveStaffPermissionCommand'>;
	apply: Command<'ApplyStaffPermissionProfileCommand', Schema['ApplyStaffPermissionProfileResponse']>;
	reorder: Command<'ReorderStaffPermissionProfilesCommand'>;
	detach: Command<'RemoveStaffPermissionProfileCommand'>;
	defaults: Command<'ConfigureStaffPermissionScopeDefaultsCommand', Schema['ConfigureStaffPermissionScopeDefaultsResponse']>;
	upload: (input: { schoolId: string; ownerKind: 'staff'; ownerId: string; file: File }) => Promise<{ attachmentId: string; photoUrl: string }>;
	display: (attachmentId: string) => string;
	updateOwnPhoto: (staffId: string, photoUrl: string | null) => void;
}

interface StaffHost {
	staffScope: () => { academicYearId: string };
	appendStaff: (member: StaffMember) => void;
	removeStaff: (id: string) => void;
	findStaff: (id: string) => StaffMember | undefined;
	mergeStaff: (members: StaffMember[]) => void;
	patchStaff: (id: string, patch: Partial<StaffMember>) => void;
	permissionAssignmentsForStaff: (id: string) => StaffPermissionAssignmentView[];
	removePermissionAssignment: (id: string) => void;
	upsertPermissionAssignment: (entry: StaffPermissionAssignmentView) => void;
	reloadPermissionData: () => Promise<void>;
}

function staffInitials(firstName: string, lastName: string): string {
	return `${firstName.trim()[0] ?? ''}${lastName.trim()[0] ?? ''}`;
}

function toStaffPermissionConfigCommand(
	assignment: StaffPermissionAssignmentView,
): StaffPermissionAssignmentConfigCommand {
	return {
		id: assignment.id,
		staffId: assignment.staffId,
		schoolId: assignment.schoolId,
		academicYearId: assignment.academicYearId,
		permission: assignment.permission,
		customScopes: assignment.customScopes ?? assignment.scopes.filter(scope => scope.kind !== 'school'),
		useDefaultScopes: assignment.useDefaultScopes ?? false,
		startsAt: assignment.startsAt,
		endsAt: assignment.endsAt,
		status: assignment.status,
	};
}

function buildOptimisticStaff(input: {
	id: string;
	identifier?: string;
	firstName: string;
	profile?: Record<string, string>;
	lastName: string;
	email?: string;
	phone?: string;
	profileRole: StaffProfileRole;
}): StaffMember {
	const email = input.email?.trim() ?? '';
	return {
		identifier: input.identifier?.trim() || null,
		id: input.id,
		firstName: input.firstName.trim(),
		lastName: input.lastName.trim(),
		name: `${input.firstName.trim()} ${input.lastName.trim()}`,
		initials: staffInitials(input.firstName, input.lastName),
		role: input.profileRole,
		department: '—',
		email,
		phone: input.phone?.trim() || null,
		classes: [],
		isActive: true,
		subjectId: null,
		photoUrl: null,
	};
}

export function createStaffService(port: StaffPort, state: StaffHost, identity: () => string | null) {
	function captureScope() {
		const scope = identity();
		return () => scope !== null && scope === identity();
	}

	function previewProfileAssignment(input: Schema['ApplyStaffPermissionProfileCommand']) {
		return port.mutate({ current: captureScope(), request: () => port.apply({ ...input, previewOnly: true }), versionKeys: [] });
	}

	function previewDefaultScopes(input: Schema['ConfigureStaffPermissionScopeDefaultsCommand']) {
		return port.mutate({ current: captureScope(), request: () => port.defaults({ ...input, previewOnly: true }), versionKeys: [] });
	}

	async function saveDefaultScopes(input: Schema['ConfigureStaffPermissionScopeDefaultsCommand'], successMessage: string) {
		const current = captureScope();
		const result = await port.mutate({ current, request: () => port.defaults(input), successMessage, versionKeys: ['staff'] });
		if (result && current())
			await state.reloadPermissionData();
		return result !== null && current();
	}

	const registrations = new Map<string, Promise<string | null>>();

	function createStaffOnPage(input: Parameters<typeof registerStaff>[0]) {
		const key = JSON.stringify([identity(), input]);
		const pending = registrations.get(key);
		if (pending)
			return pending;
		const request = registerStaff(input).finally(() => registrations.delete(key));
		registrations.set(key, request);
		return request;
	}

	async function registerStaff(
		input: {
			firstName: string;
			profile?: Record<string, string>;
			lastName: string;
			identifier?: string;
			email?: string;
			phone?: string;
			profileRole: StaffProfileRole;
			sendAccountInvitation?: boolean;
			permissionProfileId?: string;
			customScopes?: UserScopeSelection[];
			useDefaultScopes?: boolean;
			successMessage?: string;
		},
	): Promise<string | null> {
		const current = captureScope();
		const email = input.email?.trim() ?? '';
		const identifier = input.profile?.identifier?.trim() || input.identifier?.trim() || undefined;
		const creation = port.creation(input.profile);
		const id = creation.id;
		const optimistic = buildOptimisticStaff({ id, ...input });

		const payload: components['schemas']['RegisterStaffMemberCommand'] & StaffMemberProfileRolePatch = {
			...creation,
			schoolId: port.schoolId(),
			firstName: input.firstName.trim(),
			lastName: input.lastName.trim(),
			...(identifier ? { identifier } : {}),
			email: email || null,
			...(input.phone !== undefined ? { phone: input.phone.trim() || null } : {}),
			accountKind: 'human',
			isActive: true,
			serviceElevated: false,
			profileRole: input.profileRole,
			sendAccountInvitation: input.sendAccountInvitation ?? true,
		};

		const result = await port.mutate({
			current,
			request: () => port.register(payload),
			apply: () => {
				state.appendStaff(optimistic);
			},
			rollback: () => {
				state.removeStaff(id);
			},
			successMessage: input.successMessage,
			versionKeys: ['staff'],
		});

		if (!result || !current()) {
			return null;
		}

		if (input.permissionProfileId) {
			await applyStaffPermissionProfileOnPage({
				staffId: id,
				profileId: input.permissionProfileId,
				customScopes: input.customScopes ?? [],
				useDefaultScopes: input.useDefaultScopes ?? true,
			});
		}

		return current() ? id : null;
	}

	async function updateStaffProfileOnPage(
		input: {
			staffId: string;
			profile?: Record<string, string>;
			firstName: string;
			lastName: string;
			email?: string;
			phone?: string;
			profileRole?: StaffProfileRole | null;
			successMessage?: string;
		},
	): Promise<boolean> {
		const current = captureScope();
		const previous = state.findStaff(input.staffId);
		const email = input.email?.trim() ?? '';
		const nextName = `${input.firstName.trim()} ${input.lastName.trim()}`;

		const payload: components['schemas']['UpdateStaffMemberProfileCommand'] & StaffMemberProfileRolePatch = {
			staffId: input.staffId,
			...(input.profile && 'identifier' in input.profile ? { identifier: input.profile.identifier?.trim() || undefined } : {}),
			firstName: input.firstName.trim(),
			lastName: input.lastName.trim(),
			email: email || null,
			...(input.profile && 'phone' in input.profile ? { phone: input.profile.phone?.trim() || null } : {}),
			...(input.phone !== undefined ? { phone: input.phone.trim() || null } : {}),
			profileRole: input.profileRole ?? null,
		};

		const result = await port.mutate({
			current,
			request: () => port.update(payload),
			apply: () => {
				state.patchStaff(input.staffId, {
					firstName: input.firstName.trim(),
					lastName: input.lastName.trim(),
					...(input.profile && 'identifier' in input.profile ? { identifier: input.profile.identifier?.trim() || undefined } : {}),
					name: nextName,
					initials: staffInitials(input.firstName, input.lastName),
					email,
					...(input.profile && 'phone' in input.profile ? { phone: input.profile.phone?.trim() || null } : {}),
					...(input.profileRole ? { role: input.profileRole } : {}),
				});
			},
			rollback: () => {
				if (previous) {
					state.patchStaff(input.staffId, previous);
				}
			},
			successMessage: input.successMessage,
			versionKeys: ['staff'],
		});

		return result !== null;
	}

	async function updateStaffStatusOnPage(
		input: {
			staffId: string;
			isActive: boolean;
			successMessage?: string;
		},
	): Promise<boolean> {
		const current = captureScope();
		const previous = state.findStaff(input.staffId);

		const result = await port.mutate({
			current,
			request: () => port.status({
				staffId: input.staffId,
				isActive: input.isActive,
			}),
			apply: () => {
				state.patchStaff(input.staffId, { isActive: input.isActive });
			},
			rollback: () => {
				if (previous) {
					state.patchStaff(input.staffId, { isActive: previous.isActive });
				}
			},
			successMessage: input.successMessage,
			versionKeys: ['staff'],
		});

		return result !== null;
	}

	async function deleteStaffOnPage(
		staffId: string,
		options?: { successMessage?: string },
	): Promise<boolean> {
		const current = captureScope();
		const previous = state.findStaff(staffId);

		const result = await port.mutate({
			current,
			request: () => port.remove({ staffId }),
			apply: () => {
				state.removeStaff(staffId);
			},
			rollback: () => {
				if (previous) {
					state.mergeStaff([previous]);
				}
			},
			successMessage: options?.successMessage,
			versionKeys: ['staff'],
		});

		return result !== null;
	}

	async function updateStaffProfilePhotoOnPage(
		input: {
			staffId: string;
			file: File;
			successMessage?: string;
		},
	): Promise<boolean> {
		const current = captureScope();
		const resolvedSchoolId = port.schoolId();
		if (!resolvedSchoolId) {
			return false;
		}

		const previous = state.findStaff(input.staffId)?.photoUrl ?? null;

		const result = await port.mutate({
			current,
			request: async () => {
				const uploaded = await port.upload({
					ownerKind: 'staff',
					ownerId: input.staffId,
					file: input.file,
					schoolId: resolvedSchoolId,
				});
				if (!current())
					return previous;
				await port.update({
					staffId: input.staffId,
					photoUrl: uploaded.photoUrl,
				});
				return port.display(uploaded.attachmentId);
			},
			apply: () => {},
			rollback: () => {
				state.patchStaff(input.staffId, { photoUrl: previous });
				port.updateOwnPhoto(input.staffId, previous);
			},
			onSuccess: (photoUrl) => {
				state.patchStaff(input.staffId, { photoUrl });
				port.updateOwnPhoto(input.staffId, photoUrl);
			},
			successMessage: input.successMessage,
			versionKeys: ['staff'],
		});

		return result !== null;
	}

	async function saveStaffPermissionOnPage(input: { assignment: StaffPermissionAssignmentView; successMessage?: string }): Promise<boolean> {
		const current = captureScope();
		const result = await port.mutate({
			current,
			request: () => port.assign(toStaffPermissionConfigCommand(input.assignment)),
			apply: () => {},
			rollback: () => {},
			successMessage: input.successMessage,
			versionKeys: ['staff'],
		});
		if (result && current())
			await state.reloadPermissionData();
		return result !== null;
	}

	async function deleteStaffPermissionOnPage(
		input: {
			assignmentId: string;
			staffId: string;
			successMessage?: string;
		},
	): Promise<boolean> {
		const current = captureScope();
		const previous = state.permissionAssignmentsForStaff(input.staffId)
			.find(row => row.id === input.assignmentId);

		const result = await port.mutate({
			current,
			request: () => port.unassign({ assignmentId: input.assignmentId }),
			apply: () => {
				state.removePermissionAssignment(input.assignmentId);
			},
			rollback: () => {
				if (previous) {
					state.upsertPermissionAssignment(previous);
				}
			},
			successMessage: input.successMessage,
			versionKeys: ['staff'],
		});

		return result !== null;
	}

	async function applyStaffPermissionProfileOnPage(
		input: {
			staffId: string;
			profileId: string;
			customScopes: UserScopeSelection[];
			useDefaultScopes: boolean;
			successMessage?: string;
		},
	): Promise<boolean> {
		const current = captureScope();
		const { successMessage, ...command } = input;
		const academicYearId = state.staffScope().academicYearId;
		const result = await port.mutate({
			current,
			request: () => port.apply({ ...command, academicYearId }),
			successMessage,
			versionKeys: ['staff'],
		});
		if (result !== null && current())
			await state.reloadPermissionData();
		return result !== null && current();
	}

	async function reorderStaffPermissionProfilesOnPage(
		input: {
			staffId: string;
			profileIds: string[];
			successMessage?: string;
		},
	): Promise<boolean> {
		const current = captureScope();
		const { successMessage, ...command } = input;
		const academicYearId = state.staffScope().academicYearId;
		const result = await port.mutate({
			current,
			request: () => port.reorder({ ...command, academicYearId }),
			successMessage,
			versionKeys: ['staff'],
		});
		if (result !== null && current())
			await state.reloadPermissionData();
		return result !== null && current();
	}

	async function removeStaffPermissionProfileOnPage(
		input: {
			staffId: string;
			profileId: string;
			successMessage?: string;
		},
	): Promise<boolean> {
		const current = captureScope();
		const { successMessage, ...command } = input;
		const academicYearId = state.staffScope().academicYearId;
		const result = await port.mutate({
			current,
			request: () => port.detach({ ...command, academicYearId }),
			successMessage,
			versionKeys: ['staff'],
		});
		if (result !== null && current())
			await state.reloadPermissionData();
		return result !== null && current();
	}

	return {
		previewProfileAssignment,
		previewDefaultScopes,
		saveDefaultScopes,
		createStaffOnPage,
		updateStaffProfileOnPage,
		updateStaffStatusOnPage,
		deleteStaffOnPage,
		updateStaffProfilePhotoOnPage,
		saveStaffPermissionOnPage,
		deleteStaffPermissionOnPage,
		applyStaffPermissionProfileOnPage,
		reorderStaffPermissionProfilesOnPage,
		removeStaffPermissionProfileOnPage,
	};
}
