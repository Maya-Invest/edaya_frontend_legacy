import type { components } from '$lib/api/schema';
import type { EnrollmentEditorContext, ParticipationData } from '$lib/subjects/enrollment-editor';
import { placementForStudent, SUBJECT_ENROLLMENT_OPERATION_LIMIT } from '$lib/subjects/enrollment-editor';
import { EnrollmentRequest, isParticipationConflict } from '$lib/subjects/enrollment-request';

type Command = components['schemas']['ManageStudentSubjectEnrollmentsCommand'];
type Response = components['schemas']['ManageStudentSubjectEnrollmentsResponse'];
type Version = 'subjectEnrollments' | 'enrollments' | 'subjects' | 'attendance' | 'evaluations' | 'reportCards' | 'planning';

export interface SubjectEnrollmentPort {
	load: (studentId: string, academicYearId: string) => Promise<ParticipationData>;
	submit: (command: Command) => Promise<Response>;
	allowed: (context: EnrollmentEditorContext) => boolean;
	identity: () => string;
	now: () => string;
	requestId: () => string;
	translate: (key: string) => string;
	describe: (error: unknown) => string;
	notifyError: (message: string) => void;
	commit: (options: {
		current: () => boolean;
		request: () => Promise<Response>;
		versionKeys: Version[];
		successMessage: string;
	}) => Promise<Response | null>;
}

export function subjectEnrollmentService(port: SubjectEnrollmentPort) {
	const replay = new EnrollmentRequest();
	function invalid(key: string): never {
		throw new Error(port.translate(key));
	}

	async function load(context: EnrollmentEditorContext, current: () => boolean, retained: string[]) {
		const { students } = context;
		if (!students.length || new Set(students.map(row => row.id)).size !== students.length)
			invalid('participation.reselect');
		const data: ParticipationData[] = [];
		let cursor = 0;
		async function worker() {
			while (cursor < students.length && current()) {
				const index = cursor++;
				const student = students[index]!;
				const result = await port.load(student.id, context.academicYearId);
				if (!current())
					return;
				if (result.studentId !== student.id || !placementForStudent(result, context, port.now(), student.enrollmentId))
					invalid('participation.invalidPlacement');
				data[index] = result;
			}
		}

		await Promise.all(Array.from({ length: Math.min(4, students.length) }, worker));
		if (!current())
			return null;
		const offerings = data[0]!.offerings.filter(row => row.classGroupId === context.classGroupId && row.isOptional && row.isOffered);
		for (const offering of offerings) {
			if (data.some(student => !student.offerings.some(row => row.id === offering.id && row.isOptional && row.isOffered && row.participationRevision === offering.participationRevision)))
				invalid('participation.reloadReview');
		}
		if (context.classSubjectId && !offerings.some(row => row.id === context.classSubjectId))
			invalid('participation.unavailableSubject');
		if (retained.some(id => !offerings.some(row => row.id === id)))
			invalid('participation.unavailableSubject');
		return data;
	}

	async function save(
		operations: Command['operations'],
		offerings: ParticipationData['offerings'],
		current: () => boolean,
		onError: (message: string, conflict: boolean) => Promise<void>,
	) {
		if (!current() || !operations.length || operations.length > SUBJECT_ENROLLMENT_OPERATION_LIMIT)
			return false;
		const changed = new Set(operations.map(op => op.classSubjectId));
		const command = replay.prepare({
			requestId: port.requestId(),
			expectedRevisions: Object.fromEntries(offerings.filter(row => changed.has(row.id)).map(row => [row.id, row.participationRevision])),
			operations,
		});
		const result = await port.commit({
			current,
			request: async () => {
				try {
					if (!current())
						invalid('participation.permission');
					return await port.submit(command);
				}
				catch (error) {
					if (current())
						await onError(port.describe(error), isParticipationConflict(error));
					throw error;
				}
			},
			versionKeys: ['subjectEnrollments', 'enrollments', 'subjects', 'attendance', 'evaluations', 'reportCards', 'planning'],
			successMessage: port.translate('participation.saved'),
		});
		if (!result || !current())
			return false;
		replay.complete();
		return true;
	}

	async function refreshAfterSave(refresh?: () => void | Promise<void>) {
		try {
			await refresh?.();
		}
		catch {
			port.notifyError(port.translate('mutation.savedRefreshFailed'));
		}
	}

	return {
		load,
		save,
		refreshAfterSave,
		reset: () => replay.complete(),
		allowed: port.allowed,
		identity: port.identity,
		now: port.now,
		describe: port.describe,
		translate: port.translate,
	};
}
