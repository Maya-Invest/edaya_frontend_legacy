import type { components } from '$lib/api/schema';
import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type { AttendanceDay } from '$lib/types/school';
import type { SessionAttendanceRow, SessionDetail } from '$lib/types/session-detail';
import {
	activeEnrollmentsForClass,
	attendanceRecordsForSheets,
	dailyAttendanceSheetsForClass,
	listAllEntityPages,
	listAllEntityPagesByIds,
	listAllEntityPagesForIdFilters,
} from '$lib/api/entity-list-filters';
import { fetchClassPeopleSources, mapStudents } from '$lib/api/people-data';
import { buildOccurrenceAttendanceDetail } from '$lib/api/session-detail-data';
import { t } from '$lib/i18n';
import { ApiError } from '@maya-invest/edaya-api-client';
import { get } from 'svelte/store';
import { workspaceQuery } from './performance';

type SchoolClient = ReturnType<typeof getBrowserSchoolClient>;
type AttendanceSheetRaw = components['schemas']['AttendanceSheet'];
type AttendanceRaw = components['schemas']['Attendance'];

async function safeEntityList<T>(load: () => Promise<T[] | null | undefined>): Promise<T[]> {
	try {
		return (await load()) ?? [];
	}
	catch (error) {
		if (error instanceof ApiError && (error.status === 403 || error.status === 401)) {
			return [];
		}
		if (error instanceof TypeError) {
			return [];
		}
		throw error;
	}
}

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

/** A class's daily roll call is its daily attendance sheet. A submitted call counts its records; a draft counts its draft marks. */
export function mapAttendanceSheetToDay(
	sheet: AttendanceSheetRaw,
	studentCount: number,
	records: readonly AttendanceRaw[],
): AttendanceDay {
	return {
		id: sheet.id,
		classId: sheet.classGroupId,
		date: formatDate(sheet.date),
		label: get(t)('attendanceDay.dailyRollCall'),
		totalStudents: studentCount,
		recordedCount: sheet.status === 'draft'
			? sheet.draftEntries.length
			: records.filter(record => record.sheetId === sheet.id).length,
	};
}

export async function fetchClassAttendanceDaysSources(
	client: SchoolClient,
	classGroupId: string,
): Promise<{
	sheetsRaw: AttendanceSheetRaw[];
	recordsRaw: AttendanceRaw[];
	studentCount: number;
}> {
	const [sheetsRaw, enrollmentsRaw] = await Promise.all([
		safeEntityList(() => listAllEntityPages(
			query => client.entities.attendanceSheets.list(query),
			{ baseQuery: dailyAttendanceSheetsForClass(classGroupId) },
		)),
		safeEntityList(() => listAllEntityPages(
			query => client.entities.enrollments.list(query),
			{ baseQuery: activeEnrollmentsForClass(classGroupId) },
		)),
	]);

	const recordsRaw = await listAllEntityPagesForIdFilters(
		query => client.entities.attendance.list(query),
		[{ field: 'sheetId', ids: sheetsRaw.map(sheet => sheet.id) }],
	);

	return {
		sheetsRaw,
		recordsRaw,
		studentCount: enrollmentsRaw.length,
	};
}

export function mapAttendanceDays(
	sheetsRaw: AttendanceSheetRaw[],
	recordsRaw: AttendanceRaw[],
	studentCount: number,
): AttendanceDay[] {
	return sheetsRaw
		.map(sheet => mapAttendanceSheetToDay(sheet, studentCount, recordsRaw))
		.sort((a, b) => b.date.localeCompare(a.date) || b.label.localeCompare(a.label));
}

export async function loadClassAttendancePageData(
	client: SchoolClient,
	classGroupId: string,
): Promise<{ attendanceDays: AttendanceDay[] }> {
	if (workspaceQuery('attendance')) {
		const { days, studentCount } = await client.queries.getClassAttendanceOverview({ classGroupId });
		const label = get(t)('attendanceDay.dailyRollCall');
		return {
			attendanceDays: days.map(day => ({
				...day,
				classId: classGroupId,
				label,
				date: formatDate(day.date),
				totalStudents: studentCount,
			})).sort((a, b) => b.date.localeCompare(a.date)),
		};
	}
	const { sheetsRaw, recordsRaw, studentCount } = await fetchClassAttendanceDaysSources(
		client,
		classGroupId,
	);
	return {
		attendanceDays: mapAttendanceDays(sheetsRaw, recordsRaw, studentCount),
	};
}

export async function loadAttendanceDayDetail(
	client: SchoolClient,
	sheetId: string,
): Promise<SessionDetail | null> {
	if (workspaceQuery('sheet')) {
		const detail = await client.queries.getAttendanceSheetDetail({ sheetId });
		return buildOccurrenceAttendanceDetail({
			occurrenceId: sheetId,
			classGroupId: detail.classGroupId,
			classSubjectId: '',
			startsAt: detail.date,
			students: detail.students.map(student => ({
				id: student.id,
				name: `${student.firstName} ${student.lastName}`,
				initials: `${student.firstName[0] ?? ''}${student.lastName[0] ?? ''}`,
			})),
			attendanceRaw: detail.marks,
			displayLabel: get(t)('attendanceDay.dailyRollCall'),
		});
	}
	let sheet: AttendanceSheetRaw;
	try {
		sheet = await client.entities.attendanceSheets.get(sheetId);
	}
	catch {
		return null;
	}

	const classStudents = mapStudents(await fetchClassPeopleSources(client, sheet.classGroupId));
	const records = await listAllEntityPages(
		query => client.entities.attendance.list(query),
		{ baseQuery: attendanceRecordsForSheets([sheetId]) },
	);
	// A call still in draft has no records yet; show its draft marks.
	const marks = sheet.status === 'draft'
		? sheet.draftEntries.map(entry => ({ studentId: entry.studentId, status: entry.status }))
		: records;

	return buildOccurrenceAttendanceDetail({
		occurrenceId: sheet.id,
		classGroupId: sheet.classGroupId,
		classSubjectId: '',
		startsAt: sheet.date,
		students: classStudents,
		attendanceRaw: marks,
		displayLabel: get(t)('attendanceDay.dailyRollCall'),
	});
}

/** Attendance needs the complete active roster, without guardian read permissions. */
export async function loadAttendanceRoster(client: SchoolClient, classGroupId: string): Promise<SessionAttendanceRow[]> {
	if (workspaceQuery('roster'))
		return mapRoster((await client.queries.getAttendanceRoster({ classGroupId })).students);
	const enrollments = await listAllEntityPages(
		query => client.entities.enrollments.list(query),
		{ baseQuery: activeEnrollmentsForClass(classGroupId) },
	);
	const ids = [...new Set(enrollments.map(row => row.studentId))];
	const students = await listAllEntityPagesByIds(query => client.entities.students.list(query), ids);
	if (ids.some(id => !students.some(student => student.id === id))) {
		throw new Error('Incomplete attendance roster');
	}
	return mapRoster(students);
}

function mapRoster(students: { id: string; firstName: string; lastName: string }[]): SessionAttendanceRow[] {
	return students.map(student => ({
		studentId: student.id,
		studentName: `${student.firstName} ${student.lastName}`.trim(),
		studentInitials: `${student.firstName[0] ?? ''}${student.lastName[0] ?? ''}`,
	})).sort((a, b) => a.studentName.localeCompare(b.studentName));
}

/** Unlike display enrichment, the duplicate check must fail closed on read errors. A draft is not a duplicate: submitting completes it. */
export async function findAttendanceDayForDate(client: SchoolClient, classGroupId: string, date: string): Promise<AttendanceDay | undefined> {
	const sheets = await listAllEntityPages(
		query => client.entities.attendanceSheets.list(query),
		{ baseQuery: dailyAttendanceSheetsForClass(classGroupId) },
	);
	const sheet = sheets.find(row => row.status === 'submitted' && formatDate(row.date) === date);
	return sheet ? mapAttendanceSheetToDay(sheet, 0, []) : undefined;
}
