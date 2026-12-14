import type { components } from '$lib/api/schema';
import type { Guardian } from '$lib/types/school';
import type { GuardianRouteMutationOptions } from '../lib/guardian-route-mutation';

type Schemas = components['schemas'];
export interface GuardianPort {
	schoolId: () => string;
	identity: (profile?: Record<string, string>) => Pick<Partial<Schemas['Guardian']>, 'identifier' | 'sourceFullName' | 'occupation'>;
	creation: (profile?: Record<string, string>) => { id: string; requestId: string; identifier?: string };
	register: (command: Schemas['RegisterGuardianCommand']) => Promise<unknown>;
	update: (command: Schemas['UpdateGuardianProfileCommand']) => Promise<Schemas['Guardian']>;
	remove: (command: { guardianId: string }) => Promise<unknown>;
	mutate: <T>(options: GuardianRouteMutationOptions<T>) => Promise<T | null>;
	upload: (schoolId: string, guardianId: string, file: File) => Promise<{ attachmentId: string; photoUrl: string }>;
	photoUrl: (id: string) => string;
}

export interface GuardianHost {
	findGuardian: (id: string) => Guardian | undefined;
	appendGuardian: (guardian: Guardian) => void;
	patchGuardian: (id: string, patch: Partial<Guardian>) => void;
	mergeGuardians: (rows: Guardian[]) => void;
	removeGuardian: (id: string) => void;
}

type ContactInput = Partial<Pick<components['schemas']['Guardian'], 'phone' | 'alternativePhone' | 'email' | 'emailNotificationsEnabled' | 'smsNotificationsEnabled' | 'pushNotificationsEnabled'>>;
function contactPatch(input: ContactInput): ContactInput {
	return Object.fromEntries(['phone', 'alternativePhone', 'email', 'emailNotificationsEnabled', 'smsNotificationsEnabled', 'pushNotificationsEnabled'].filter(key => input[key as keyof ContactInput] !== undefined).map(key => [key, input[key as keyof ContactInput]]));
}

function guardianInitials(firstName: string, lastName: string): string {
	return `${firstName.trim()[0] ?? ''}${lastName.trim()[0] ?? ''}`;
}

export function createGuardianService(port: GuardianPort, state: GuardianHost, identity: () => string | null) {
	function buildOptimisticGuardian(input: ContactInput & {
		id: string;
		profile?: Record<string, string>;
		identifier?: string;
		firstName: string;
		lastName: string;
		hasAccess?: boolean;
	}): Guardian {
		const email = input.email?.trim() ?? '';
		const phone = input.phone?.trim() ?? '';
		return {
			...port.identity(input.profile),
			identifier: input.identifier?.trim() || null,
			id: input.id,
			firstName: input.firstName.trim(),
			lastName: input.lastName.trim(),
			name: `${input.firstName.trim()} ${input.lastName.trim()}`.trim(),
			initials: guardianInitials(input.firstName, input.lastName),
			relation: 'Legal guardian',
			hasAccess: input.hasAccess ?? true,
			...contactPatch(input),
			email,
			phone,
			studentIds: [],
			preferredContact: email ? 'email' : phone ? 'phone' : 'email',
			subjectId: null,
			photoUrl: null,
		};
	}

	async function createGuardianOnPage(
		input: ContactInput & {
			firstName: string;
			profile?: Record<string, string>;
			lastName: string;
			identifier?: string;
			hasAccess?: boolean;
			sendAccountInvitation?: boolean;
			successMessage?: string;
		},
	): Promise<string | null> {
		const email = input.email?.trim() ?? '';
		const phone = input.phone?.trim() ?? '';
		const identifier = input.profile?.identifier?.trim() || input.identifier?.trim() || undefined;
		const creation = port.creation(input.profile);
		const id = creation.id;
		const optimistic = buildOptimisticGuardian({ id, ...input });

		const scope = identity();
		const current = () => scope !== null && scope === identity();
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
				phone: phone || null,
				...contactPatch(input),
				hasAccess: input.hasAccess ?? true,
				sendAccountInvitation: input.sendAccountInvitation ?? true,
			}),
			apply: () => {
				state.appendGuardian(optimistic);
			},
			rollback: () => {
				state.removeGuardian(id);
			},
			successMessage: input.successMessage,
			versionKeys: ['guardians'],
		});

		return result ? id : null;
	}

	async function updateGuardianContactOnPage(
		input: ContactInput & {
			guardianId: string;
			profile?: Record<string, string>;
			firstName: string;
			lastName: string;
			hasAccess?: boolean;
			successMessage?: string;
		},
	): Promise<boolean> {
		const email = input.email?.trim() ?? '';
		const phone = input.phone?.trim() ?? '';

		const scope = identity();
		const current = () => scope !== null && scope === identity();
		const result = await port.mutate({
			current,
			request: () => port.update({
				guardianId: input.guardianId,
				...port.identity(input.profile),
				firstName: input.firstName.trim(),
				lastName: input.lastName.trim(),
				...contactPatch(input),
				...(input.hasAccess !== undefined ? { hasAccess: input.hasAccess } : {}),
			}),
			onSuccess: (saved) => {
				state.patchGuardian(input.guardianId, {
					...port.identity(input.profile),
					firstName: input.firstName.trim(),
					lastName: input.lastName.trim(),
					name: `${input.firstName.trim()} ${input.lastName.trim()}`.trim(),
					initials: guardianInitials(input.firstName, input.lastName),
					...contactPatch(input),
					email: saved.email ?? '',
					phone: saved.phone ?? '',
					alternativePhone: saved.alternativePhone,
					emailNotificationsEnabled: saved.emailNotificationsEnabled,
					smsNotificationsEnabled: saved.smsNotificationsEnabled,
					pushNotificationsEnabled: saved.pushNotificationsEnabled,
					...(input.hasAccess !== undefined ? { hasAccess: input.hasAccess } : {}),
					preferredContact: email ? 'email' : phone ? 'phone' : 'email',
				});
			},
			successMessage: input.successMessage,
			versionKeys: ['guardians'],
		});

		return result !== null;
	}

	async function deleteGuardianOnPage(
		guardianId: string,
		options?: { successMessage?: string },
	): Promise<boolean> {
		const previous = state.findGuardian(guardianId);

		const scope = identity();
		const current = () => scope !== null && scope === identity();
		const result = await port.mutate({
			current,
			request: () => port.remove({ guardianId }),
			apply: () => {
				state.removeGuardian(guardianId);
			},
			rollback: () => {
				if (previous) {
					state.mergeGuardians([previous]);
				}
			},
			successMessage: options?.successMessage,
			versionKeys: ['guardians'],
		});

		return result !== null;
	}

	async function updateGuardianProfilePhotoOnPage(
		input: {
			guardianId: string;
			file: File;
			successMessage?: string;
		},
	): Promise<boolean> {
		const resolvedSchoolId = port.schoolId();
		if (!resolvedSchoolId) {
			return false;
		}

		const previous = state.findGuardian(input.guardianId)?.photoUrl ?? null;

		const scope = identity();
		const current = () => scope !== null && scope === identity();
		const result = await port.mutate({
			current,
			request: async () => {
				const uploaded = await port.upload(resolvedSchoolId, input.guardianId, input.file);
				if (!current())
					throw new Error('Context changed');
				await port.update({ guardianId: input.guardianId, photoUrl: uploaded.photoUrl });
				return port.photoUrl(uploaded.attachmentId);
			},
			apply: () => {},
			rollback: () => {
				state.patchGuardian(input.guardianId, { photoUrl: previous });
			},
			onSuccess: (photoUrl) => {
				state.patchGuardian(input.guardianId, { photoUrl });
			},
			successMessage: input.successMessage,
			versionKeys: ['guardians'],
		});

		return result !== null;
	}

	return {
		create: createGuardianOnPage,
		update: updateGuardianContactOnPage,
		remove: deleteGuardianOnPage,
		photo: updateGuardianProfilePhotoOnPage,
	};
}
