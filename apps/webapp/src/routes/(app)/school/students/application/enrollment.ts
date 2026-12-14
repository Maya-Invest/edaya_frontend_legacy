import type { components } from '$lib/api/schema';
import type { AcademicYear, StudentEnrollmentHistoryItem } from '$lib/types/school';
import type { StudentRouteMutationOptions } from '../lib/student-route-mutation';

type Schemas = components['schemas'];
type Subjects = Schemas['StudentSubjectEnrollmentsResponse'];
interface EnrollmentPort {
	placements: (studentId: string) => Promise<StudentEnrollmentHistoryItem[]>;
	participation: (query: { studentId: string; academicYearId?: string }) => Promise<Subjects>;
	offerings: (classGroupId: string) => Promise<{ subjectId: string; isOffered?: boolean }[]>;
	enroll: (input: Schemas['EnrollStudentCommand']) => Promise<{ classGroupId: string; id: string }>;
	transfer: (input: Schemas['TransferStudentCommand']) => Promise<unknown>;
	nextId: () => string;
	now: () => string;
}

export interface TransferDraft {
	enrollmentId: string;
	studentId: string;
	nextClassGroupId: string;
	effectiveAt?: string;
	successMessage?: string;
	acknowledgedDroppedSubjectIds?: string[];
	onRequestError?: (message: string) => void;
}

export function createEnrollmentService(port: EnrollmentPort) {
	return {
		placements: (studentId: string) => port.placements(studentId),
		subjects: (studentId: string, academicYearId: string) =>
			port.participation({ studentId, academicYearId: academicYearId || undefined }),
		assign: (studentId: string, classGroupId: string, id: string) =>
			port.enroll({ id, studentId, classGroupId, createdAt: port.now() }),
		async preview(studentId: string, enrollmentId: string, nextClassGroupId: string) {
			const [data, destination] = await Promise.all([
				port.participation({ studentId }),
				port.offerings(nextClassGroupId),
			]);
			const now = port.now();
			const choices = new Set(data.enrollments.filter(row =>
				row.studentClassEnrollmentId === enrollmentId && !row.deletedAt && (!row.endedAt || row.endedAt > now)
				&& (row.scope === 'annual' || row.periods.some(period => period.endsAt > now)),
			).map(row => row.classSubjectId));
			return data.offerings.filter(row => choices.has(row.id) && row.isOptional
				&& !destination.some(target => target.subjectId === row.subjectId && target.isOffered))
				.map(row => ({ subjectId: row.subjectId, name: row.name }));
		},
		prepareTransfer(input: TransferDraft) {
			const nextEnrollmentId = `enr-${input.studentId}-${port.nextId()}`;
			return {
				nextEnrollmentId,
				request: () => port.transfer({
					enrollmentId: input.enrollmentId,
					nextEnrollmentId,
					nextClassGroupId: input.nextClassGroupId,
					acknowledgedDroppedSubjectIds: input.acknowledgedDroppedSubjectIds,
					effectiveAt: input.effectiveAt ?? port.now(),
				}),
			};
		},
	};
}

export interface EnrollmentDependencies {
	service: ReturnType<typeof createEnrollmentService>;
	mutate: <T>(options: StudentRouteMutationOptions<T>) => Promise<T | null>;
	canRead: (scope: { studentId?: string; classId?: string }) => boolean;
	scope: () => readonly unknown[];
	context: { yearId: string; years: AcademicYear[] };
}
