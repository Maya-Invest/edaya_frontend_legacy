import type { components } from '$lib/api/schema';
import type { Guardian, HealthRecord, PedagogicalNote, StaffMember } from '$lib/types/school';
import type { StudentRouteMutationOptions } from '../lib/student-route-mutation';

type Schemas = components['schemas'];
type Command<T extends keyof Schemas> = (input: Schemas[T]) => Promise<unknown>;
export interface LinkDraft {
	guardianId: string;
	studentId: string;
	relationship?: string;
	relationshipFields?: Omit<Schemas['UpdateGuardianStudentLinkCommand'], 'guardianId' | 'studentId'>;
	successMessage?: string;
}

export interface ProfilePort {
	update: Command<'UpdateStudentProfileCommand'>;
	link: Command<'LinkGuardianToStudentCommand'>;
	addNote: Command<'CreateStudentNoteCommand'>;
	editNote: Command<'UpdateStudentNoteCommand'>;
	publish: Command<'PublishStudentPhotoCommand'>;
	review: Command<'ReviewStudentPhotoCommand'>;
	upload: (schoolId: string, studentId: string, file: File) => Promise<{ attachmentId: string }>;
	photoUrl: (attachmentId: string) => string;
	requestId: (operation: 'publish' | 'review', studentId: string) => string;
	now: () => string;
	nextId: () => string;
}

export function createProfileService(port: ProfilePort) {
	return {
		update: (input: Schemas['UpdateStudentProfileCommand']) => port.update(input),
		editNote: (input: Schemas['UpdateStudentNoteCommand']) => port.editNote(input),
		addNote: (input: Schemas['CreateStudentNoteCommand']) => port.addNote(input),
		noteId: (studentId: string) => `note-${studentId}-${port.nextId()}`,
		now: () => port.now(),
		photoUrl: (id: string) => port.photoUrl(id),
		async publishPhoto(schoolId: string, studentId: string, file: File, current: () => boolean) {
			const { attachmentId } = await port.upload(schoolId, studentId, file);
			if (!current())
				throw new Error('Context changed');
			await port.publish({ requestId: port.requestId('publish', studentId), studentId, attachmentId });
			return { photoUrl: port.photoUrl(attachmentId), photoAttachmentId: attachmentId };
		},
		reviewPhoto(studentId: string, pending: Pick<Schemas['StudentPhotoSubmission'], 'id' | 'version'>, rejectionReason?: string) {
			return port.review({
				requestId: port.requestId('review', studentId),
				submissionId: pending.id,
				expectedVersion: pending.version,
				...(rejectionReason === undefined ? { decision: 'approve' as const } : { decision: 'reject' as const, rejectionReason: rejectionReason.trim() }),
			});
		},
		link(input: LinkDraft) {
			return port.link({
				id: `gl-${input.guardianId}-${input.studentId}`,
				guardianId: input.guardianId,
				studentId: input.studentId,
				relationship: input.relationship ?? 'parent',
				isPrimary: false,
				isBillingContact: false,
				legalGuardian: false,
				canPickup: false,
				emergencyContactPriority: null,
				receivesAcademicReports: true,
				receivesAttendanceAlerts: true,
				contactRestrictions: null,
				notes: null,
				...input.relationshipFields,
				createdAt: port.now(),
			});
		},
	};
}

export interface ProfileDependencies {
	service: ReturnType<typeof createProfileService>;
	mutate: <T>(options: StudentRouteMutationOptions<T>) => Promise<T | null>;
	scope: () => readonly unknown[];
	schoolId: () => string;
	authorId: () => string;
	can: typeof import('$lib/permissions').hasPermission;
	health: (studentId: string) => Promise<HealthRecord | undefined>;
	notes: (studentId: string, signal: AbortSignal) => Promise<{ pedagogicalNotes: PedagogicalNote[]; staff: Pick<StaffMember, 'id' | 'name'>[] }>;
	guardians: (studentId: string, signal: AbortSignal) => Promise<Guardian[]>;
	mapCategory: (category: string, title?: string | null) => PedagogicalNote['category'];
	saveHealth: typeof import('$lib/api/mutations/student-ops.mutations').upsertStudentHealthProfileMutation;
	updateStatus: typeof import('$lib/api/mutations/student-ops.mutations').updateStudentStatusMutation;
}
