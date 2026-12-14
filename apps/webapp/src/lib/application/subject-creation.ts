import type { runMutation } from '$lib/api/mutations/run-mutation';
import type { Subject } from '$lib/types/school';
import type { SchoolCommand } from './school-operations';
import { toCanonicalCatalogText } from '$lib/i18n/catalog-label';
import { createSubjectForClass } from '$lib/subjects/create-subject-for-class';
import {
	createSubjectForGradeLevel,
	createSubjectImportIdsForGradeLevel,
} from '$lib/subjects/create-subject-for-grade-level';

export interface SubjectCreationPort {
	schoolId: () => string | null;
	now: () => number;
	error: (key: string) => void;
	runMutation: typeof runMutation;
	classGroup: (id: string) => Promise<{ gradeLevelId: string; academicYearId: string }>;
	configureSubject: (input: Parameters<SchoolCommand<'configureSubject'>>[0]) => Promise<unknown>;
}

export function createSubjectCreation(ports: SubjectCreationPort) {
	async function createSubjectForClassMutation(input: {
		classGroupId: string;
		name: string;
		disciplineId?: string | null;
		code?: string | null;
		coefficient?: number | null;
		reportModuleId?: string | null;
		expectedReportConfigurationRevision?: number;
		shortName?: string | null;
		isOptional?: boolean;

		categoryId: string;
		color: Subject['color'];
		successMessage?: string;
	}): Promise<string | null> {
		const schoolId = ports.schoolId();
		if (!schoolId) {
			ports.error('subjects.noSchool');
			return null;
		}

		const subjectId = `subj-${ports.now().toString(36)}`;
		const classSubjectId = `cs-${input.classGroupId}-${subjectId.slice(-6)}`;
		const createdAt = new Date(ports.now()).toISOString();

		const result = await ports.runMutation(async () => {
			await createSubjectForClass(ports, {
				schoolId,
				classGroupId: input.classGroupId,
				subjectId,
				classSubjectId,
				name: toCanonicalCatalogText(input.name),
				disciplineId: input.disciplineId,
				code: input.code ?? undefined,
				coefficient: input.coefficient ?? undefined,
				shortName: input.shortName ?? undefined,
				isOptional: input.isOptional,
				categoryId: input.categoryId,
				color: input.color,
				createdAt,
			});
			return classSubjectId;
		}, { successMessage: input.successMessage, versionKeys: ['subjects', 'planning', 'reportCards'] });
		return result ? classSubjectId : null;
	}

	async function createSubjectForGradeLevelMutation(input: {
		gradeLevelId: string;
		academicYearId: string;
		classGroupIds: string[];
		name: string;
		disciplineId?: string | null;
		code?: string | null;
		coefficient?: number | null;
		reportModuleId?: string | null;
		expectedReportConfigurationRevision?: number;
		shortName?: string | null;
		isOptional?: boolean;

		categoryId: string;
		color: Subject['color'];
		successMessage?: string;
	}): Promise<string | null> {
		const schoolId = ports.schoolId();
		if (!schoolId) {
			ports.error('subjects.noSchool');
			return null;
		}
		if (!input.academicYearId) {
			ports.error('subjects.noAcademicYear');
			return null;
		}

		const seed = ports.now().toString(36);
		const { subjectId, classSubjectIdsByClassGroupId } = createSubjectImportIdsForGradeLevel(
			0,
			input.gradeLevelId,
			input.classGroupIds,
			seed,
		);
		const createdAt = new Date(ports.now()).toISOString();

		const result = await ports.runMutation(async () => {
			await createSubjectForGradeLevel(ports, {
				schoolId,
				academicYearId: input.academicYearId,
				gradeLevelId: input.gradeLevelId,
				subjectId,
				classSubjectIdsByClassGroupId,
				name: toCanonicalCatalogText(input.name),
				reportModuleId: input.reportModuleId,
				expectedReportConfigurationRevision: input.expectedReportConfigurationRevision,
				disciplineId: input.disciplineId,
				code: input.code ?? undefined,
				coefficient: input.coefficient ?? undefined,
				shortName: input.shortName ?? undefined,
				isOptional: input.isOptional,
				categoryId: input.categoryId,
				color: input.color,
				createdAt,
			});
			return subjectId;
		}, {
			successMessage: input.successMessage,
			versionKeys: ['subjects', 'reportCards'],
		});
		return result;
	}

	return { createSubjectForClassMutation, createSubjectForGradeLevelMutation };
}
