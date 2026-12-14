import type { components } from '$lib/api/schema';
import type { Enrollment, EnrollmentPeriod, SubjectSelection } from './subject-selection';
import { selectionChanged, selectionFor, selectionKey } from './subject-selection';

export type ParticipationData = components['schemas']['StudentSubjectEnrollmentsResponse'];
export type EnrollmentOperation = components['schemas']['ManageStudentSubjectEnrollmentsCommand']['operations'][number];
export interface EnrollmentStudent { id: string; name: string; enrollmentId?: string }
export interface EnrollmentEditorContext {
	schoolId: string;
	academicYearId: string;
	classGroupId: string;
	className: string;
	yearName: string;
	zone: string;
	students: EnrollmentStudent[];
	/** Omitted when choosing subjects from a student list. */
	classSubjectId?: string;
	/** Teaching roster entry: choose recipients inside the same editor. */
	chooseStudents?: boolean;
}
export interface SubjectDraft { enabled: boolean; explicit: boolean; selection: SubjectSelection }
export const SUBJECT_ENROLLMENT_OPERATION_LIMIT = 500;

export function enrollmentSelectionClass(rows: readonly { id: string; classId: string; enrollmentId?: string }[], selectedIds: readonly string[]): string | null {
	if (!selectedIds.length)
		return null;
	const byId = new Map(rows.map(row => [row.id, row]));
	const selected = selectedIds.map(id => byId.get(id));
	const classId = selected[0]?.classId;
	return classId && selected.every(row => row?.classId === classId && row.enrollmentId) ? classId : null;
}

export function editorPlacement(data: ParticipationData, context: EnrollmentEditorContext, now: string) {
	return placementForStudent(data, context, now, context.students.find(row => row.id === data.studentId)?.enrollmentId);
}

export function placementForStudent(data: ParticipationData, context: EnrollmentEditorContext, now: string, expected?: string) {
	const candidates = data.placements.filter(row => row.academicYearId === context.academicYearId
		&& row.classGroupId === context.classGroupId && row.status === 'active'
		&& (!row.endedAt || row.endedAt > now) && (!expected || expected === row.id));
	return candidates.length === 1 ? candidates[0] : undefined;
}

export function editorEnrollment(data: ParticipationData, context: EnrollmentEditorContext, subjectId: string, now: string): Enrollment | undefined {
	return enrollmentFor(data, editorPlacement(data, context, now)?.id, subjectId);
}

function enrollmentFor(data: ParticipationData, placementId: string | undefined, subjectId: string) {
	return data.enrollments.find(row => row.studentClassEnrollmentId === placementId && row.classSubjectId === subjectId && !row.deletedAt);
}

// Match Array.find's first occurrence, including an absent optional placement ID.
function indexRoster(data: ParticipationData[], context: EnrollmentEditorContext) {
	const expected = new Map<string, string | undefined>();
	for (const student of context.students) {
		if (!expected.has(student.id))
			expected.set(student.id, student.enrollmentId);
	}
	const byId = new Map<string, ParticipationData>();
	for (const row of data) {
		if (!byId.has(row.studentId))
			byId.set(row.studentId, row);
	}
	return { expected, byId };
}

export function editorCommonSelection(data: ParticipationData[], context: EnrollmentEditorContext, studentIds: readonly string[], subjectId: string, now: string): SubjectSelection | null {
	const { byId, expected } = indexRoster(data, context);
	const choices = studentIds.map((id) => {
		const student = byId.get(id);
		const placement = student && placementForStudent(student, context, now, expected.get(id));
		return selectionFor(student ? enrollmentFor(student, placement?.id, subjectId) : undefined);
	});
	return choices.length && choices.every(choice => selectionKey(choice) === selectionKey(choices[0]!)) ? choices[0]! : null;
}

/** Completed periods can be retained, but never newly assigned to another student. */
export function preserveCompletedPeriods(selection: SubjectSelection, previous: Enrollment | undefined, periods: EnrollmentPeriod[], today: string): SubjectSelection {
	if (selection.scope !== 'periods')
		return selection;
	const completed = new Set(periods.filter(period => String(period.endDate).slice(0, 10) < today).map(period => period.id));
	const ids = [...selection.periodIds.filter(id => !completed.has(id)), ...(previous?.periods.filter(period => completed.has(period.periodId)).map(period => period.periodId) ?? [])];
	return ids.length ? { scope: 'periods', periodIds: [...new Set(ids)].sort() } : { scope: 'none' };
}

export function editorOperations(data: ParticipationData[], context: EnrollmentEditorContext, studentIds: readonly string[], drafts: Record<string, SubjectDraft>, now: string, today: string): EnrollmentOperation[] {
	const operations: EnrollmentOperation[] = [];
	const { byId, expected } = indexRoster(data, context);
	const enabled = Object.entries(drafts).filter(([, draft]) => draft.enabled && draft.explicit);
	for (const studentId of studentIds) {
		const student = byId.get(studentId);
		const placement = student && placementForStudent(student, context, now, expected.get(studentId));
		if (!student || !placement)
			throw new Error('participation.invalidPlacement');
		for (const [classSubjectId, draft] of enabled) {
			const previous = enrollmentFor(student, placement.id, classSubjectId);
			const selection = preserveCompletedPeriods(draft.selection, previous, student.periods, today);
			if (selectionChanged(selection, previous))
				operations.push({ studentClassEnrollmentId: placement.id, classSubjectId, selection });
		}
	}
	return operations;
}
