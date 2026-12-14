import type { AssessmentKind, Evaluation, Student, Subject } from '$lib/types/school';
import type { AssessmentSetup } from './directory';
import { kindCompleteAssessmentTiming } from '$lib/academic/assessment-timing';
import { normalizedDescription } from '../lib/evaluation-helpers';

interface AssessmentHost {
	subjectsFor: (classId: string) => Pick<Subject, 'name' | 'id'>[];
	studentsFor: (classId: string) => Pick<Student, 'id'>[];
	appendEvaluation: (row: Evaluation) => void;
	removeEvaluation: (id: string) => void;
}
export interface AssessmentDraft {
	classGroupId: string;
	classSubjectId: string;
	title: string;
	description?: string;
	attachments?: Evaluation['attachments'];
	maxScore: number;
	coefficient?: number;
	kind?: AssessmentKind;
	dueAt?: string;
	startsAt?: string;
	endsAt?: string;
	lessonSessionId?: string | null;
	successMessage?: string;
}

function buildOptimisticEvaluation(host: AssessmentHost, input: {
	id: string;
	classGroupId: string;
	classSubjectId: string;
	title: string;
	kind: AssessmentKind;
	maxScore: number;
	coefficient: number;
	date: string;
	description?: string;
	attachments?: Evaluation['attachments'];
	dueDate?: string;
	startsAt?: string;
	endsAt?: string;
	lessonSessionId?: string | null;
}): Evaluation {
	const subject = host.subjectsFor(input.classGroupId).find(entry => entry.id === input.classSubjectId);
	const students = host.studentsFor(input.classGroupId);
	return {
		id: input.id,
		classId: input.classGroupId,
		classSubjectId: input.classSubjectId,
		title: input.title.trim(),
		subject: subject?.name ?? '-',
		kind: input.kind,
		date: input.date,
		coefficient: input.coefficient,
		averageMark: 0,
		marksAvailable: false,
		outOf: input.maxScore,
		graded: 0,
		total: students.length,
		description: input.description?.trim() ?? '',
		dueDate: input.dueDate,
		assignedDate: input.dueDate,
		startsAt: input.startsAt,
		endsAt: input.endsAt,
		lessonSessionId: input.lessonSessionId,
		attachments: input.attachments ?? [],
		submissions: students.map(student => ({
			studentId: student.id,
			status: 'missing' as const,
		})),
		submittedCount: 0,
	};
}

export function assessmentSetup(port: AssessmentSetup, host: AssessmentHost, identity: () => string) {
	const pending = new Set<string>();
	async function create(input: AssessmentDraft, scope: string) {
		const periodId = port.period();
		if (!periodId) {
			return null;
		}
		const kind = input.kind ?? 'quiz';
		const timing = kindCompleteAssessmentTiming({
			kind,
			dueAt: input.dueAt,
			startsAt: input.startsAt,
			endsAt: input.endsAt,
			lessonSessionId: input.lessonSessionId,
		});
		if (!timing) {
			return null;
		}
		const id = `asm-${port.nextId()}`;
		const assessmentDate = timing.kind === 'homework'
			? timing.dueAt
			: (timing.startsAt ?? port.today()).slice(0, 10);
		const optimistic = buildOptimisticEvaluation(host, {
			id,
			classGroupId: input.classGroupId,
			classSubjectId: input.classSubjectId,
			title: input.title,
			kind,
			maxScore: input.maxScore,
			coefficient: input.coefficient ?? 1,
			date: assessmentDate,
			description: input.description,
			attachments: input.attachments,
			dueDate: timing.kind === 'homework' ? timing.dueAt : undefined,
			startsAt: timing.kind === 'homework' ? undefined : timing.startsAt ?? undefined,
			endsAt: timing.kind === 'homework' ? undefined : timing.endsAt ?? undefined,
			lessonSessionId: timing.kind === 'homework' ? null : timing.lessonSessionId,
		});
		const description = normalizedDescription(input.description);
		const result = await port.mutate({
			current: () => identity() === scope && port.period() === periodId,
			request: () => port.create({
				id,
				classGroupId: input.classGroupId,
				classSubjectId: input.classSubjectId,
				periodId,
				title: input.title.trim(),
				...(description ? { description } : {}),
				kind,
				maxScore: input.maxScore,
				coefficient: input.coefficient ?? 1,
				attachments: input.attachments ?? [],
				createdAt: port.now(),
				dueAt: timing.dueAt,
				startsAt: timing.startsAt,
				endsAt: timing.endsAt,
				lessonSessionId: timing.lessonSessionId,
			}),
			successMessage: input.successMessage,
			versionKeys: ['evaluations'],
			apply: () => {
				host.appendEvaluation(optimistic);
			},
			rollback: () => {
				host.removeEvaluation(id);
			},
		});
		return result ? id : null;
	}
	return async (input: AssessmentDraft) => {
		const scope = identity();
		const key = JSON.stringify([scope, port.period(), input.classGroupId]);
		if (pending.has(key))
			return null;
		pending.add(key);
		try {
			return await create(input, scope);
		}
		finally {
			pending.delete(key);
		}
	};
}
