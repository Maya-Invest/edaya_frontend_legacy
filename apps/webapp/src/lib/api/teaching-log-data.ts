import type { components } from '$lib/api/schema';
import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type { ClassSubjectInstructorSources } from '$lib/api/teacher-display';
import type { LogEntry } from '$lib/types/teaching-log';
import {
	classGroupScope,
	listAllEntityPages,
	listAllEntityPagesByIds,
	listAllEntityPagesForIdFilters,
	uniqueIds,
} from '$lib/api/entity-list-filters';
import { readableLogbookNote } from '$lib/api/session-detail-data';
import {
	fetchClassSubjectInstructorSourcesBundle,

	teacherNameForClassSubject,
} from '$lib/api/teacher-display';

import { workspaceQuery } from './performance';

type SchoolClient = ReturnType<typeof getBrowserSchoolClient>;

type LessonSessionRaw = components['schemas']['LessonSession'];
type ClassSubjectProgressRaw = components['schemas']['ClassSubjectProgress'];
type ClassSubjectMatterRaw = components['schemas']['ClassSubjectMatter'];
type ClassSubjectRaw = components['schemas']['ClassSubject'];
type SubjectRaw = components['schemas']['Subject'];

export interface TeachingLogSources extends ClassSubjectInstructorSources {
	subjectMattersRaw?: components['schemas']['SubjectMatter'][];
	lessonSessionsRaw: LessonSessionRaw[];
	classSubjectProgressRaw: ClassSubjectProgressRaw[];
	classSubjectMattersRaw: ClassSubjectMatterRaw[];
	classSubjectsRaw: ClassSubjectRaw[];
	subjectsRaw: SubjectRaw[];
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

function subjectNameForClassSubject(
	classSubjectId: string,
	classSubjectsRaw: ClassSubjectRaw[],
	subjectsRaw: SubjectRaw[],
): string {
	const classSubject = classSubjectsRaw.find(entry => entry.id === classSubjectId);
	if (!classSubject) {
		return 'Unknown subject';
	}

	const subject = subjectsRaw.find(entry => entry.id === classSubject.subjectId);
	return subject?.name ?? 'Unknown subject';
}

function teacherNameForClassSubjectFromSources(
	classSubjectId: string,
	sources: TeachingLogSources,
): string {
	return teacherNameForClassSubject(classSubjectId, sources);
}

export async function fetchClassTeachingLogSources(
	client: SchoolClient,
	classGroupId: string,
	classSubjectId?: string,
): Promise<TeachingLogSources> {
	if (workspaceQuery('logbook'))
		return client.queries.getClassLogbook({ classGroupId, classSubjectId });
	const [
		lessonSessionsRaw,
		classSubjectsRaw,
	] = await Promise.all([
		listAllEntityPages(query => client.entities.lessonSessions.list(query), {
			baseQuery: { ...classGroupScope(classGroupId), ...(classSubjectId ? { classSubjectId } : {}) },
		}),
		listAllEntityPages(query => client.entities.classSubjects.list(query), {
			baseQuery: { ...classGroupScope(classGroupId), ...(classSubjectId ? { id: classSubjectId } : {}) },
		}),
	]);

	const lessonSessionIds = uniqueIds(lessonSessionsRaw.map(session => session.id));
	const classSubjectIds = uniqueIds(classSubjectsRaw.map(classSubject => classSubject.id));
	const subjectIds = uniqueIds(classSubjectsRaw.map(classSubject => classSubject.subjectId));

	const [
		classSubjectProgressRaw,
		classSubjectMattersRaw,
		subjectsRaw,
	] = await Promise.all([
		listAllEntityPagesForIdFilters(
			query => client.entities.classSubjectProgress.list(query),
			[{ field: 'lessonSessionId', ids: lessonSessionIds }],
		),
		listAllEntityPagesForIdFilters(
			query => client.entities.classSubjectMatters.list(query),
			[{ field: 'classSubjectId', ids: classSubjectIds }],
		),
		listAllEntityPagesByIds(query => client.entities.subjects.list(query), subjectIds),
	]);

	const subjectMattersRaw = await listAllEntityPagesByIds(query => client.entities.subjectMatters.list(query), uniqueIds(classSubjectMattersRaw.map(link => link.subjectMatterId)));
	const instructorSources = await fetchClassSubjectInstructorSourcesBundle(client, classSubjectIds);

	return {
		lessonSessionsRaw,
		classSubjectProgressRaw,
		classSubjectMattersRaw,
		classSubjectsRaw,
		subjectsRaw,
		subjectMattersRaw,
		...instructorSources,
	};
}

function matterNameForProgress(
	progress: ClassSubjectProgressRaw,
	classSubjectMattersRaw: ClassSubjectMatterRaw[],
	subjectMattersRaw: components['schemas']['SubjectMatter'][] = [],
): string {
	const link = classSubjectMattersRaw.find(entry => entry.id === progress.classSubjectMatterId);
	if (!link) {
		return '';
	}
	const matter = subjectMattersRaw.find(entry => entry.id === link.subjectMatterId);
	return matter?.name ?? '';
}

export function mapTeachingLogEntries(
	sources: TeachingLogSources,
	subjectName?: string,
): LogEntry[] {
	const progressBySession = new Map<string, ClassSubjectProgressRaw[]>();
	for (const progress of sources.classSubjectProgressRaw) {
		const current = progressBySession.get(progress.lessonSessionId) ?? [];
		current.push(progress);
		progressBySession.set(progress.lessonSessionId, current);
	}

	return sources.lessonSessionsRaw
		.filter((session) => {
			if (!subjectName) {
				return true;
			}
			return subjectNameForClassSubject(
				session.classSubjectId,
				sources.classSubjectsRaw,
				sources.subjectsRaw,
			) === subjectName;
		})
		.map((session) => {
			const subject = subjectNameForClassSubject(
				session.classSubjectId,
				sources.classSubjectsRaw,
				sources.subjectsRaw,
			);
			const progressRecords = progressBySession.get(session.id) ?? [];
			const chapters = progressRecords.map(entry => ({
				matterId: entry.classSubjectMatterId,
				name: matterNameForProgress(entry, sources.classSubjectMattersRaw, sources.subjectMattersRaw),
				completed: entry.completed,
				notes: entry.notes,
			}));

			return {
				id: session.id,
				classId: session.classGroupId,
				date: formatDate(session.startsAt),
				subject,
				teacher: teacherNameForClassSubjectFromSources(
					session.classSubjectId,
					sources,
				),
				chapter: chapters.map(row => row.name).filter(Boolean).join(' · ') || session.displayLabel,
				chapters,
				content: readableLogbookNote(session.sessionNote),
				notes: '',
				attachments: undefined,
			} satisfies LogEntry;
		})
		.sort((left, right) => (left.date < right.date ? 1 : -1));
}

export async function fetchTeachingLogEntries(
	classGroupId: string,
	client?: SchoolClient,
	options?: { subjectName?: string; classSubjectId?: string },
): Promise<LogEntry[]> {
	const resolvedClient = client ?? (await import('$lib/api/school-client')).getBrowserSchoolClient();
	const sources = await fetchClassTeachingLogSources(resolvedClient, classGroupId, options?.classSubjectId);
	return mapTeachingLogEntries(sources, options?.subjectName);
}
