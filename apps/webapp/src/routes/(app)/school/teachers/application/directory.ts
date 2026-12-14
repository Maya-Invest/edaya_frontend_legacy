import type { DocumentIssuance, DocumentTemplateCatalogItem } from '$lib/api/documents-types';
import type { StaffFeedbackTeacherTarget } from '$lib/api/family-feedback-types';
import type { components, operations } from '$lib/api/schema';
import type { PaginatedTeachersData, TeachersPageRequest } from '$lib/api/teachers-data';
import type { AcademicYear, School, Teacher } from '$lib/types/school';
import type { TeacherPort } from './teachers';

type Schema = components['schemas'];
interface TeacherScope { schoolId: string; academicYearId: string }
type DocumentActions = typeof import('$lib/api/mutations/documents.mutations');

export interface TimetablePort {
	years: Pick<AcademicYear, 'id' | 'schoolId' | 'startDate' | 'endDate'>[];
	schools: Pick<School, 'id' | 'timeZone'>[];
	read: (query: Schema['GetTeacherTimetableQuery']) => Promise<{ events: Schema['TimetableEvent'][] }>;
}

export interface TeacherDirectory {
	scope: () => TeacherScope;
	nextId: (prefix: 'ta' | 'tu') => string;
	identity: () => string;
	year: () => string;
	period: () => string;
	navigate: (href: string) => void;
	directoryQueries: boolean;
	page: (input: NonNullable<operations['queries.getTeacherDirectory']['parameters']['query']>, signal: AbortSignal) => Promise<{
		teachers: Teacher[];
		result: { assignmentCounts: Record<string, number>; total: number };
	}>;
	legacyPage: (signal: AbortSignal | undefined, scope: TeacherScope, input: TeachersPageRequest) => Promise<PaginatedTeachersData>;
	detail: (id: string) => Promise<Teacher | null>;
	labels: (ids: string[]) => ReturnType<typeof import('$lib/api/subjects-data').loadClassSubjectLabels>;
	unavailable: (teacherId: string, academicYearId: string) => Promise<Schema['TeacherUnavailability'][]>;
	choices: (classGroupId: string) => Promise<{ classSubjects: Schema['ClassSubject'][]; subjects: Schema['Subject'][] }>;
	assignments: (teacherId: string, academicYearId: string) => Promise<Schema['TeacherAssignment'][]>;
	activeAssignments: (teacherId: string, academicYearId: string) => Promise<Schema['TeacherAssignment'][]>;
	assessments: (classIds: string[], periodId: string) => Promise<Schema['Assessment'][]>;
	targets: (teacherId: string, year: string | undefined, signal: AbortSignal) => Promise<StaffFeedbackTeacherTarget[]>;
	documents: {
		list: (teacherId: string, academicYearId: string) => Promise<[DocumentIssuance[], DocumentTemplateCatalogItem[]]>;
		retry: DocumentActions['retryDocumentIssuanceMutation'];
		download: DocumentActions['downloadDocumentMutation'];
		request: DocumentActions['requestDocumentIssuanceMutation'];
		cancel: DocumentActions['voidDocumentIssuanceMutation'];
	};
	timetable: TimetablePort;
	commands: TeacherPort;
}
