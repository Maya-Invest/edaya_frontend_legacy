import type { SubjectCreationPort } from '$lib/application/subject-creation';
import type { Subject } from '$lib/types/school';

export interface CreateSubjectForGradeLevelInput {
	schoolId: string;
	academicYearId: string;
	gradeLevelId: string;
	subjectId: string;
	classSubjectIdsByClassGroupId: Record<string, string>;
	name: string;
	disciplineId?: string | null;
	shortName?: string;
	isOptional?: boolean;

	code?: string;
	coefficient?: number;
	reportModuleId?: string | null;
	expectedReportConfigurationRevision?: number;
	categoryId: string;
	color?: Subject['color'];
	createdAt?: string;
}

export function createSubjectImportIdsForGradeLevel(
	index: number,
	gradeLevelId: string,
	classGroupIds: readonly string[],
	seed = Date.now().toString(36),
): {
	subjectId: string;
	classSubjectIdsByClassGroupId: Record<string, string>;
} {
	const subjectId = `subj-${seed}-${index}`;
	const classSubjectIdsByClassGroupId = Object.fromEntries(
		classGroupIds.map(classGroupId => [
			classGroupId,
			`cs-${classGroupId}-${subjectId.slice(-6)}`,
		]),
	);

	return {
		subjectId,
		classSubjectIdsByClassGroupId,
	};
}

export async function createSubjectForGradeLevel(
	ports: Pick<SubjectCreationPort, 'configureSubject'>,
	input: CreateSubjectForGradeLevelInput,
): Promise<{ subjectId: string; classSubjectIds: string[] }> {
	const createdAt = input.createdAt ?? new Date().toISOString();
	const code = input.code?.trim() ?? '';

	await ports.configureSubject({
		id: input.subjectId,
		gradeLevelId: input.gradeLevelId,
		academicYearId: input.academicYearId,
		classSubjectIdsByClassGroupId: input.classSubjectIdsByClassGroupId,
		name: input.name.trim(),
		reportModuleId: input.reportModuleId,
		expectedReportConfigurationRevision: input.expectedReportConfigurationRevision,
		disciplineId: input.disciplineId,
		shortName: input.shortName ?? undefined,
		isOptional: input.isOptional,
		categoryId: input.categoryId,
		color: input.color ?? 'mint',
		...(code ? { code } : {}),
		...(input.coefficient != null ? { coefficient: input.coefficient } : {}),
		createdAt,
	});

	return {
		subjectId: input.subjectId,
		classSubjectIds: Object.values(input.classSubjectIdsByClassGroupId),
	};
}
