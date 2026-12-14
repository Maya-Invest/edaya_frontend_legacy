import type { components } from '$lib/api/schema';

type TeacherAssignment = components['schemas']['TeacherAssignment'];

export function createTeacherAssignmentPayload(input: {
	academicYearId: string;
	id: string;
	teacherId: string;
	kind: TeacherAssignment['kind'];
	classSubjectId?: string | null;
	classGroupId?: string | null;
	responsibility?: string | null;
	startsAt?: string | null;
	endsAt?: string | null;
	status?: TeacherAssignment['status'];
	original?: TeacherAssignment;
}): TeacherAssignment {
	return {
		...input.original,
		id: input.id,
		teacherId: input.teacherId,
		academicYearId: input.academicYearId,
		kind: input.kind,
		classSubjectId: input.kind === 'subject' ? (input.classSubjectId ?? null) : null,
		classGroupId: input.classGroupId ?? null,
		responsibility: input.responsibility ?? null,
		startsAt: input.startsAt ?? null,
		endsAt: input.endsAt ?? null,
		status: input.status ?? 'active',
	};
}
