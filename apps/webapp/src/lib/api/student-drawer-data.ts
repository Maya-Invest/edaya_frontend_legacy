import type { components } from '$lib/api/schema';
import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type {
	IncidentSanctionRow,
	StudentAttendanceHistoryItem,
	StudentEnrollmentHistoryItem,
	StudentGradeRow,
} from '$lib/types/school';
import { mapAssessmentToEvaluation } from '$lib/api/assessment-mapping';
import {
	assessmentResultsForStudents,
	attendanceForStudents,
	disciplinaryActionsForIncident,
	enrollmentsForStudents,
	listAllEntityPages,
	listAllEntityPagesByIds,
	uniqueIds,
} from '$lib/api/entity-list-filters';

import { workspaceQuery } from './performance';

type SchoolClient = ReturnType<typeof getBrowserSchoolClient>;
type EnrollmentRaw = components['schemas']['StudentClassEnrollment'];
type AssessmentRaw = components['schemas']['Assessment'];
type AssessmentResultRaw = components['schemas']['AssessmentResult'];
type AttendanceRaw = components['schemas']['Attendance'];
type LessonSessionRaw = components['schemas']['LessonSession'];
type ClassSubjectRaw = components['schemas']['ClassSubject'];
type SubjectRaw = components['schemas']['Subject'];
type AttendanceSheetRaw = components['schemas']['AttendanceSheet'];
type StudentDisciplinaryActionRaw = components['schemas']['StudentDisciplinaryAction'];
type DisciplinaryActionRaw = components['schemas']['DisciplinaryAction'];

function formatDate(value: unknown): string {
	if (!value) {
		return '';
	}
	if (value instanceof Date) {
		return value.toISOString().slice(0, 10);
	}
	if (typeof value === 'string') {
		return value.slice(0, 10);
	}
	return String(value).slice(0, 10);
}

function formatTime(value: unknown): string {
	if (!value) {
		return '—';
	}
	const date = value instanceof Date ? value : new Date(String(value));
	if (Number.isNaN(date.getTime())) {
		return '—';
	}
	const hours = `${date.getUTCHours()}`.padStart(2, '0');
	const minutes = `${date.getUTCMinutes()}`.padStart(2, '0');
	return `${hours}:${minutes}`;
}

export function mapStudentEnrollmentHistory(
	enrollmentsRaw: EnrollmentRaw[],
	classNames: ReadonlyMap<string, string>,
): StudentEnrollmentHistoryItem[] {
	return enrollmentsRaw
		.map(enrollment => ({
			id: enrollment.id,
			classGroupId: enrollment.classGroupId,
			className: classNames.get(enrollment.classGroupId) ?? enrollment.classGroupId,
			academicYearId: enrollment.academicYearId,
			status: enrollment.status,
			enrolledAt: formatDate(enrollment.enrolledAt),
			endedAt: enrollment.endedAt ? formatDate(enrollment.endedAt) : undefined,
			endReason: enrollment.endReason ?? null,
			progressionDecision: enrollment.progressionDecision,
			progressionDecidedAt: enrollment.progressionDecidedAt ? formatDate(enrollment.progressionDecidedAt) : undefined,
			progressionDecidedBy: enrollment.progressionDecidedBy,
			progressionNotes: enrollment.progressionNotes,
			previousEnrollmentId: enrollment.previousEnrollmentId,
			closedBy: enrollment.closedBy,
			enrollmentIndex: enrollment.enrollmentIndex,
		}))
		.sort((left, right) => right.enrolledAt.localeCompare(left.enrolledAt));
}

export async function loadStudentEnrollmentHistory(
	client: SchoolClient,
	studentId: string,
): Promise<StudentEnrollmentHistoryItem[]> {
	if (workspaceQuery('placements')) {
		const { enrollments, classes } = await client.queries.getStudentPlacementHistory({ studentId });
		return mapStudentEnrollmentHistory(enrollments, new Map(classes.map(row => [row.id, row.name])));
	}
	const enrollmentsRaw = await listAllEntityPages(
		query => client.entities.enrollments.list(query),
		{ baseQuery: enrollmentsForStudents([studentId]) },
	);
	const classIds = uniqueIds(enrollmentsRaw.map(enrollment => enrollment.classGroupId));
	const classGroupsRaw = await listAllEntityPagesByIds(
		query => client.entities.classGroups.list(query),
		classIds,
	);
	const classNames = new Map(classGroupsRaw.map(entry => [entry.id, entry.name]));
	return mapStudentEnrollmentHistory(enrollmentsRaw, classNames);
}

export function mapStudentGradeRows(
	resultsRaw: AssessmentResultRaw[],
	assessmentsRaw: AssessmentRaw[],
	subjectsRaw: SubjectRaw[],
	classSubjectsRaw: ClassSubjectRaw[],
): StudentGradeRow[] {
	const assessmentsById = new Map(assessmentsRaw.map(assessment => [assessment.id, assessment]));
	const subjectById = new Map(subjectsRaw.map(subject => [subject.id, subject]));
	const classSubjectById = new Map(classSubjectsRaw.map(entry => [entry.id, entry]));

	return resultsRaw
		.map((result) => {
			const assessment = assessmentsById.get(result.assessmentId);
			if (!assessment) {
				return null;
			}

			const classSubject = classSubjectById.get(assessment.classSubjectId);
			const subject = classSubject ? subjectById.get(classSubject.subjectId) : undefined;
			const evaluation = mapAssessmentToEvaluation(assessment, {
				subjectName: subject?.name ?? assessment.title,
				classSize: 0,
				results: [result],
			});

			return {
				assessmentId: assessment.id,
				classGroupId: assessment.classGroupId,
				title: evaluation.title,
				subject: evaluation.subject,
				date: evaluation.date,
				score: typeof result.score === 'number' ? result.score : null,
				outOf: evaluation.outOf,
				coefficient: evaluation.coefficient,
				kind: evaluation.kind,
			} satisfies StudentGradeRow;
		})
		.filter((row): row is StudentGradeRow => row !== null)
		.sort((left, right) => right.date.localeCompare(left.date));
}

export async function loadStudentGradeRows(
	client: SchoolClient,
	studentId: string,
): Promise<StudentGradeRow[]> {
	const resultsRaw = await listAllEntityPages(
		query => client.entities.assessmentResults.list(query),
		{ baseQuery: assessmentResultsForStudents([studentId]) },
	);
	const assessmentIds = uniqueIds(resultsRaw.map(result => result.assessmentId));
	if (assessmentIds.length === 0) {
		return [];
	}

	const assessmentsRaw = await listAllEntityPagesByIds(
		query => client.entities.assessments.list(query),
		assessmentIds,
	);
	const classSubjectIds = uniqueIds(assessmentsRaw.map(assessment => assessment.classSubjectId));
	const classSubjectsRaw = await listAllEntityPagesByIds(
		query => client.entities.classSubjects.list(query),
		classSubjectIds,
	);
	const subjectIds = uniqueIds(classSubjectsRaw.map(entry => entry.subjectId));
	const subjectsRaw = await listAllEntityPagesByIds(
		query => client.entities.subjects.list(query),
		subjectIds,
	);

	return mapStudentGradeRows(
		resultsRaw,
		assessmentsRaw,
		subjectsRaw,
		classSubjectsRaw,
	);
}

export function mapStudentAttendanceHistory(
	recordsRaw: AttendanceRaw[],
	sheetsById: ReadonlyMap<string, AttendanceSheetRaw>,
	lessonSessionsById: ReadonlyMap<string, LessonSessionRaw>,
): StudentAttendanceHistoryItem[] {
	return recordsRaw
		.map((record) => {
			const sheet = sheetsById.get(record.sheetId);
			const session = sheet?.lessonSessionId ? lessonSessionsById.get(sheet.lessonSessionId) : undefined;
			const isDaily = sheet?.kind === 'daily' || (!sheet && record.sheetId.startsWith('daily:'));
			return {
				id: record.id,
				date: formatDate(session?.startsAt ?? sheet?.date),
				time: formatTime(session?.startsAt),
				label: isDaily ? 'Appel du jour' : (session?.displayLabel ?? 'Cours'),
				status: record.status,
				kind: isDaily ? 'daily' : 'session',
			} satisfies StudentAttendanceHistoryItem;
		})
		.sort((left, right) => `${right.date}${right.time}`.localeCompare(`${left.date}${left.time}`));
}

export async function loadStudentAttendanceHistory(
	client: SchoolClient,
	studentId: string,
): Promise<StudentAttendanceHistoryItem[]> {
	const recordsRaw = await listAllEntityPages(
		query => client.entities.attendance.list(query),
		{ baseQuery: attendanceForStudents([studentId]) },
	);
	if (!recordsRaw.length) {
		return [];
	}

	// Each record's date and lesson come from its attendance sheet.
	const sheetsRaw = await listAllEntityPagesByIds(query => client.entities.attendanceSheets.list(query), uniqueIds(recordsRaw.map(record => record.sheetId)));
	const lessonSessionIds = uniqueIds((sheetsRaw ?? []).map(sheet => sheet.lessonSessionId).filter((id): id is string => Boolean(id)));
	const lessonSessionsRaw = await listAllEntityPagesByIds(query => client.entities.lessonSessions.list(query), lessonSessionIds);

	return mapStudentAttendanceHistory(
		recordsRaw,
		new Map((sheetsRaw ?? []).map(entry => [entry.id, entry])),
		new Map((lessonSessionsRaw ?? []).map(entry => [entry.id, entry])),
	);
}

export function mapIncidentSanctions(
	sanctionsRaw: StudentDisciplinaryActionRaw[],
	disciplinaryActionsRaw: Pick<DisciplinaryActionRaw, 'id' | 'name'>[],
	studentNames: ReadonlyMap<string, string>,
): IncidentSanctionRow[] {
	const actionById = new Map(disciplinaryActionsRaw.map(action => [action.id, action]));

	return sanctionsRaw
		.map(sanction => ({
			id: sanction.id,
			studentId: sanction.studentId,
			studentName: studentNames.get(sanction.studentId) ?? sanction.studentId,
			actionName: actionById.get(sanction.disciplinaryActionId)?.name ?? sanction.disciplinaryActionId,
			status: sanction.status,
			notes: typeof sanction.notes === 'string' ? sanction.notes : undefined,
		}))
		.sort((left, right) => left.studentName.localeCompare(right.studentName));
}

export async function loadIncidentSanctions(
	client: SchoolClient,
	incidentId: string,
	studentNames: ReadonlyMap<string, string>,
): Promise<IncidentSanctionRow[]> {
	if (workspaceQuery('sanctions')) {
		const { sanctions, actions } = await client.queries.getIncidentSanctions({ incidentId });
		return mapIncidentSanctions(sanctions, actions, studentNames);
	}
	const sanctionsRaw = await listAllEntityPages(
		query => client.entities.studentDisciplinaryActions.list(query),
		{ baseQuery: disciplinaryActionsForIncident(incidentId) },
	);
	if (!sanctionsRaw.length) {
		return [];
	}

	const actionIds = uniqueIds(sanctionsRaw.map(sanction => sanction.disciplinaryActionId));
	const disciplinaryActionsRaw = await listAllEntityPagesByIds(
		query => client.entities.disciplinaryActions.list(query),
		actionIds,
	);

	return mapIncidentSanctions(sanctionsRaw, disciplinaryActionsRaw, studentNames);
}
