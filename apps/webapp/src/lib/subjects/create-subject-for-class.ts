import type { SubjectCreationPort } from '$lib/application/subject-creation';
import type { Subject } from '$lib/types/school';

export interface CreateSubjectForClassInput {
	schoolId: string;
	classGroupId: string;
	subjectId: string;
	classSubjectId: string;
	name: string;
	disciplineId?: string | null;
	shortName?: string;
	isOptional?: boolean;

	code?: string;
	coefficient?: number;
	categoryId: string;
	color?: Subject['color'];
	createdAt?: string;
}

export function createSubjectImportIds(
	index: number,
	classGroupId: string,
	seed = Date.now().toString(36),
): { subjectId: string; classSubjectId: string } {
	const subjectId = `subj-${seed}-${index}`;
	const classSubjectId = `cs-${classGroupId}-${subjectId.slice(-6)}`;
	return { subjectId, classSubjectId };
}

export async function createSubjectForClass(
	ports: Pick<SubjectCreationPort, 'classGroup' | 'configureSubject'>,
	input: CreateSubjectForClassInput,
): Promise<void> {
	const classGroup = await ports.classGroup(input.classGroupId);
	await ports.configureSubject({
		id: input.subjectId,
		gradeLevelId: classGroup.gradeLevelId,
		academicYearId: classGroup.academicYearId,
		name: input.name.trim(),
		disciplineId: input.disciplineId,
		shortName: input.shortName ?? undefined,
		isOptional: input.isOptional,
		categoryId: input.categoryId,
		color: input.color ?? 'mint',
		coefficient: input.coefficient,
		classSubjectIdsByClassGroupId: { [input.classGroupId]: input.classSubjectId },
		createdAt: input.createdAt ?? new Date().toISOString(),
	});
}
