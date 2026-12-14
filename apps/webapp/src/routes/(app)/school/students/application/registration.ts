import type { components } from '$lib/api/schema';

type Register = components['schemas']['RegisterStudentCommand'];
type Enroll = components['schemas']['EnrollStudentCommand'];
type Profile = Record<string, string>;

export interface StudentDraft {
	firstName: string;
	lastName: string;
	classGroupId: string;
	birthDate?: string;
	profile?: Profile;
	successMessage?: string;
}

export interface StudentRegistrationPort {
	creation: (profile?: Profile) => { id: string; requestId: string; identifier?: string };
	identity: (profile?: Profile) => Partial<Register>;
	date: (input: string) => string | undefined;
	now: () => string;
	register: (command: Register) => Promise<unknown>;
	enroll: (command: Enroll) => Promise<unknown>;
}

// The creation key belongs to the draft. A retry after a partial commit must reuse it.
export function createRegistration(port: StudentRegistrationPort, source: 'school' | 'class') {
	return async (input: StudentDraft, schoolId: string, current: () => boolean) => {
		if (!schoolId || !current())
			return null;
		const creation = port.creation(input.profile);
		const enrollment = {
			id: `enr-${creation.id}`,
			studentId: creation.id,
			classGroupId: input.classGroupId,
			createdAt: port.now(),
		};
		await port.register({
			...creation,
			schoolId,
			...(source === 'school' ? port.identity(input.profile) : {}),
			firstName: input.firstName.trim(),
			lastName: input.lastName.trim(),
			birthDate: port.date(input.birthDate ?? ''),
		});
		if (!current())
			return null;
		await port.enroll(enrollment);
		return current() ? creation.id : null;
	};
}
