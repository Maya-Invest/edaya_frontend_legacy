import type { components } from '$lib/api/schema';
import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type { Guardian, Student } from '$lib/types/school';
import type { EntityQuery } from '@maya-invest/edaya-api-client';
import {
	activeEnrollmentsForClass,
	assessmentsForClassPeriod,
	DEFAULT_LIST_PAGE_SIZE,
	ENROLLMENT_LIST_ORDER,
	enrollmentsForStudents,
	entitiesByIds,
	GUARDIAN_LIST_ORDER,
	guardianLinksForGuardians,
	guardianLinksForStudents,
	guardiansByIds,
	listAllEntityPages,
	listAllEntityPagesByIds,
	listAllEntityPagesForIdFilters,
	paginatedList,
	schoolScopedEntityList,
	STUDENT_LIST_ORDER,
	uniqueIds,
} from '$lib/api/entity-list-filters';
import { formatDateInput } from '$lib/date/format';
import { ApiError } from '@maya-invest/edaya-api-client';
import { workspaceQuery } from './performance';

type SchoolClient = ReturnType<typeof getBrowserSchoolClient>;

const SCHOOL_ROSTER_SCOPE
	= 'School students administration route loads paginated school roster data.';

const SCHOOL_GUARDIANS_SCOPE
	= 'School guardians administration lists all guardians; only guardian-linked students and enrollments are fetched by id.';

type StudentRaw = components['schemas']['Student'];
type EnrollmentRaw = components['schemas']['StudentClassEnrollment'];
type GuardianRaw = components['schemas']['Guardian'];
type GuardianLinkRaw = components['schemas']['GuardianStudentLink'];
type AttendanceRaw = components['schemas']['Attendance'];
type AssessmentRaw = components['schemas']['Assessment'];
type AssessmentResultRaw = components['schemas']['AssessmentResult'];

export interface PeopleSources {
	studentsRaw: StudentRaw[];
	enrollmentsRaw: EnrollmentRaw[];
	guardiansRaw: GuardianRaw[];
	linksRaw: GuardianLinkRaw[];
}

export interface StudentMetricsSources {
	attendanceRaw: AttendanceRaw[];
	assessmentsRaw: AssessmentRaw[];
	resultsRaw: AssessmentResultRaw[];
}

export interface PeopleData {
	students: Student[];
	guardians: Guardian[];
}

export interface PaginatedPeopleData extends PeopleData {
	totalStudents: number;
}

export interface PaginatedGuardiansData extends PeopleData {
	totalGuardians: number;
}

interface PaginatedPeopleSourcesWithMetrics extends PeopleSources {
	totalStudents: number;
	metrics: StudentMetricsSources;
}

export interface PeoplePageRequest {
	schoolId: string;
	offset?: number;
	limit?: number;
	classGroupId?: string;
}

function emptyStudentMetricsSources(): StudentMetricsSources {
	return {
		attendanceRaw: [],
		assessmentsRaw: [],
		resultsRaw: [],
	};
}

function initialsFor(firstName: string, lastName: string): string {
	return `${firstName[0] ?? ''}${lastName[0] ?? ''}`;
}

function mapGuardianRelation(link: GuardianLinkRaw | undefined): string {
	if (!link) {
		return 'Legal guardian';
	}

	const relationship = link.relationship?.trim();
	if (relationship) {
		return relationship;
	}

	if (link.legalGuardian) {
		return 'Legal guardian';
	}

	return 'Guardian';
}

function mapPreferredContact(guardian: GuardianRaw): Guardian['preferredContact'] {
	return guardian.phone ? 'phone' : 'email';
}

function guardianDisplayName(
	guardian: Pick<GuardianRaw, 'firstName' | 'lastName'> | null | undefined,
): string {
	if (!guardian) {
		return 'Non renseigné';
	}

	return `${guardian.firstName} ${guardian.lastName}`;
}

function groupRows<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
	const groups = new Map<string, T[]>();
	for (const row of rows) {
		const id = key(row);
		const group = groups.get(id);
		if (group) {
			group.push(row);
		}
		else {
			groups.set(id, [row]);
		}
	}
	return groups;
}

function computeAttendancePercent(records: AttendanceRaw[]): number | null {
	if (records.length === 0) {
		return null;
	}

	const attended = records.filter(record => record.status === 'present' || record.status === 'late').length;
	return Math.round((attended / records.length) * 1000) / 10;
}

function computeStudentAverage(
	resultsRaw: AssessmentResultRaw[],
	assessmentsById: Map<string, AssessmentRaw>,
): number {
	let weightedSum = 0;
	let totalCoefficient = 0;

	for (const result of resultsRaw) {
		if (typeof result.score !== 'number') {
			continue;
		}

		const assessment = assessmentsById.get(result.assessmentId);
		if (!assessment) {
			continue;
		}

		const coefficient = assessment.coefficient ?? 1;
		const maxScore = assessment.maxScore > 0 ? assessment.maxScore : 20;
		const normalized = (result.score / maxScore) * 20;
		weightedSum += normalized * coefficient;
		totalCoefficient += coefficient;
	}

	if (totalCoefficient === 0) {
		return 0;
	}

	return Math.round((weightedSum / totalCoefficient) * 100) / 100;
}

function mapStudentAcademicBadge(average: number): Student['academicBadge'] {
	if (average >= 16) {
		return 'honor';
	}
	if (average > 0 && average < 10) {
		return 'warning';
	}
	return null;
}

function mapStudentApiStatus(status: StudentRaw['status']): Student['status'] {
	if (status === 'inactive' || status === 'archived' || status === 'graduated') {
		return status;
	}
	return 'active';
}

async function listRosterPages<T>(
	list: (query: EntityQuery) => Promise<T[] | null | undefined>,
	baseQuery: EntityQuery,
): Promise<T[]> {
	return listAllEntityPages(query => list(query), { baseQuery });
}

export async function fetchPeopleSources(client: SchoolClient, schoolId: string): Promise<PeopleSources> {
	const studentsRaw = await listRosterPages(
		query => client.entities.students.list(query),
		{
			...schoolScopedEntityList(schoolId, SCHOOL_ROSTER_SCOPE),
			$orderBy: STUDENT_LIST_ORDER,
		},
	);
	const studentIds = uniqueIds(studentsRaw.map(student => student.id));
	if (studentIds.length === 0) {
		return {
			studentsRaw,
			enrollmentsRaw: [],
			guardiansRaw: [],
			linksRaw: [],
		};
	}

	const [enrollmentsRaw, linksRaw] = await Promise.all([
		listRosterPages(
			query => client.entities.enrollments.list(query),
			enrollmentsForStudents(studentIds),
		),
		listRosterPages(
			query => client.entities.guardianLinks.list(query),
			guardianLinksForStudents(studentIds),
		),
	]);
	const guardianIds = uniqueIds(linksRaw.map(link => link.guardianId));
	const guardiansRaw = guardianIds.length > 0
		? await listRosterPages(
				query => client.entities.guardians.list(query),
				guardiansByIds(guardianIds),
			)
		: [];

	return {
		studentsRaw,
		enrollmentsRaw,
		guardiansRaw,
		linksRaw,
	};
}

async function fetchPeopleSourcesPageWithMetrics(
	client: SchoolClient,
	request: PeoplePageRequest,
): Promise<PaginatedPeopleSourcesWithMetrics> {
	if (request.classGroupId) {
		return fetchClassPeopleSourcesPageWithMetrics(client, request.classGroupId, request);
	}

	const limit = request.limit ?? DEFAULT_LIST_PAGE_SIZE;
	const offset = request.offset ?? 0;
	const rosterScope = schoolScopedEntityList(request.schoolId, SCHOOL_ROSTER_SCOPE);
	const studentFilter = paginatedList(rosterScope, {
		limit,
		offset,
		orderBy: STUDENT_LIST_ORDER,
	});

	const [studentsRaw, totalStudents] = await Promise.all([
		client.entities.students.list(studentFilter),
		client.entities.students.count(rosterScope).then(result => result.count),
	]);

	const studentIds = uniqueIds((studentsRaw ?? []).map(student => student.id));
	if (studentIds.length === 0) {
		return {
			studentsRaw: [],
			enrollmentsRaw: [],
			guardiansRaw: [],
			linksRaw: [],
			totalStudents,
			metrics: emptyStudentMetricsSources(),
		};
	}

	const enrollmentsPromise = listAllEntityPagesForIdFilters(
		query => client.entities.enrollments.list(query),
		[{ field: 'studentId', ids: studentIds }],
	);
	const linksPromise = listAllEntityPagesForIdFilters(
		query => client.entities.guardianLinks.list(query),
		[{ field: 'studentId', ids: studentIds }],
	);
	const guardiansPromise = linksPromise.then((linksRaw) => {
		const guardianIds = uniqueIds(linksRaw.map(link => link.guardianId));
		return listAllEntityPagesByIds(query => client.entities.guardians.list(query), guardianIds);
	});
	const metricsPromise = fetchStudentMetricsSources(client, studentIds);

	const [enrollmentsRaw, linksRaw, guardiansRaw, metrics] = await Promise.all([
		enrollmentsPromise,
		linksPromise,
		guardiansPromise,
		metricsPromise,
	]);

	return {
		studentsRaw: studentsRaw ?? [],
		enrollmentsRaw,
		guardiansRaw: guardiansRaw ?? [],
		linksRaw: linksRaw ?? [],
		totalStudents,
		metrics,
	};
}

async function fetchClassPeopleSourcesPageWithMetrics(
	client: SchoolClient,
	classGroupId: string,
	request: Pick<PeoplePageRequest, 'limit' | 'offset'> = {},
): Promise<PaginatedPeopleSourcesWithMetrics> {
	const limit = request.limit ?? DEFAULT_LIST_PAGE_SIZE;
	const offset = request.offset ?? 0;
	const enrollmentScope = activeEnrollmentsForClass(classGroupId);
	const enrollmentFilter = paginatedList(enrollmentScope, {
		limit,
		offset,
		orderBy: ENROLLMENT_LIST_ORDER,
	});

	const [enrollmentsRaw, totalStudents] = await Promise.all([
		client.entities.enrollments.list(enrollmentFilter),
		client.entities.enrollments.count(enrollmentScope).then(result => result.count),
	]);

	const studentIds = uniqueIds((enrollmentsRaw ?? []).map(enrollment => enrollment.studentId));
	if (studentIds.length === 0) {
		return {
			studentsRaw: [],
			enrollmentsRaw: enrollmentsRaw ?? [],
			guardiansRaw: [],
			linksRaw: [],
			totalStudents,
			metrics: emptyStudentMetricsSources(),
		};
	}

	const studentsPromise = listAllEntityPagesByIds(
		query => client.entities.students.list(query),
		studentIds,
	);
	const linksPromise = listAllEntityPagesForIdFilters(
		query => client.entities.guardianLinks.list(query),
		[{ field: 'studentId', ids: studentIds }],
	);
	const guardiansPromise = linksPromise.then((linksRaw) => {
		const guardianIds = uniqueIds(linksRaw.map(link => link.guardianId));
		return listAllEntityPagesByIds(query => client.entities.guardians.list(query), guardianIds);
	});
	const metricsPromise = fetchStudentMetricsSources(client, studentIds);

	const [studentsRaw, linksRaw, guardiansRaw, metrics] = await Promise.all([
		studentsPromise,
		linksPromise,
		guardiansPromise,
		metricsPromise,
	]);

	return {
		studentsRaw: studentsRaw ?? [],
		enrollmentsRaw: enrollmentsRaw ?? [],
		guardiansRaw: guardiansRaw ?? [],
		linksRaw: linksRaw ?? [],
		totalStudents,
		metrics,
	};
}

export async function fetchPeopleSourcesPage(
	client: SchoolClient,
	request: PeoplePageRequest,
): Promise<PeopleSources & { totalStudents: number }> {
	const sources = await fetchPeopleSourcesPageWithMetrics(client, request);
	return {
		studentsRaw: sources.studentsRaw,
		enrollmentsRaw: sources.enrollmentsRaw,
		guardiansRaw: sources.guardiansRaw,
		linksRaw: sources.linksRaw,
		totalStudents: sources.totalStudents,
	};
}

export async function fetchGuardiansPeopleSourcesPage(
	client: SchoolClient,
	request: PeoplePageRequest,
): Promise<PeopleSources & { totalGuardians: number }> {
	const limit = request.limit ?? DEFAULT_LIST_PAGE_SIZE;
	const offset = request.offset ?? 0;
	const guardiansScope = schoolScopedEntityList(request.schoolId, SCHOOL_GUARDIANS_SCOPE);
	const guardianFilter = paginatedList(guardiansScope, {
		limit,
		offset,
		orderBy: GUARDIAN_LIST_ORDER,
	});

	const [guardiansRaw, totalGuardians] = await Promise.all([
		client.entities.guardians.list(guardianFilter),
		client.entities.guardians.count(guardiansScope).then(result => result.count),
	]);
	const guardianIds = uniqueIds((guardiansRaw ?? []).map(guardian => guardian.id));

	if (guardianIds.length === 0) {
		return {
			studentsRaw: [],
			enrollmentsRaw: [],
			guardiansRaw: guardiansRaw ?? [],
			linksRaw: [],
			totalGuardians,
		};
	}

	const linksRaw = await listAllEntityPagesForIdFilters(
		query => client.entities.guardianLinks.list(query),
		[{ field: 'guardianId', ids: guardianIds }],
	);
	const studentIds = uniqueIds(linksRaw.map(link => link.studentId));

	if (studentIds.length === 0) {
		return {
			studentsRaw: [],
			enrollmentsRaw: [],
			guardiansRaw: guardiansRaw ?? [],
			linksRaw,
			totalGuardians,
		};
	}

	const [studentsRaw, enrollmentsRaw] = await Promise.all([
		listAllEntityPagesByIds(query => client.entities.students.list(query), studentIds),
		listAllEntityPagesForIdFilters(
			query => client.entities.enrollments.list(query),
			[{ field: 'studentId', ids: studentIds }],
		),
	]);

	return {
		studentsRaw: studentsRaw ?? [],
		enrollmentsRaw: enrollmentsRaw ?? [],
		guardiansRaw: guardiansRaw ?? [],
		linksRaw,
		totalGuardians,
	};
}

export async function fetchGuardiansPeopleSources(client: SchoolClient, schoolId: string): Promise<PeopleSources> {
	const guardiansRaw = await listAllEntityPages(
		query => client.entities.guardians.list(query),
		{ baseQuery: schoolScopedEntityList(schoolId, SCHOOL_GUARDIANS_SCOPE) },
	);
	const guardianIds = uniqueIds(guardiansRaw.map(guardian => guardian.id));

	if (guardianIds.length === 0) {
		return {
			studentsRaw: [],
			enrollmentsRaw: [],
			guardiansRaw,
			linksRaw: [],
		};
	}

	const linksRaw = await listAllEntityPagesForIdFilters(
		query => client.entities.guardianLinks.list(query),
		[{ field: 'guardianId', ids: guardianIds }],
	);
	const studentIds = uniqueIds(linksRaw.map(link => link.studentId));

	if (studentIds.length === 0) {
		return {
			studentsRaw: [],
			enrollmentsRaw: [],
			guardiansRaw,
			linksRaw,
		};
	}

	const [
		studentsRaw,
		enrollmentsRaw,
	] = await Promise.all([
		listAllEntityPagesByIds(query => client.entities.students.list(query), studentIds),
		listAllEntityPagesForIdFilters(
			query => client.entities.enrollments.list(query),
			[{ field: 'studentId', ids: studentIds }],
		),
	]);

	return {
		studentsRaw,
		enrollmentsRaw,
		guardiansRaw,
		linksRaw,
	};
}

export async function fetchClassPeopleSources(
	client: SchoolClient,
	classGroupId: string,
): Promise<PeopleSources> {
	const enrollmentsRaw = await listAllEntityPages(
		query => client.entities.enrollments.list(query),
		{ baseQuery: activeEnrollmentsForClass(classGroupId) },
	);
	const studentIds = uniqueIds(enrollmentsRaw.map(enrollment => enrollment.studentId));

	if (studentIds.length === 0) {
		return {
			studentsRaw: [],
			enrollmentsRaw,
			guardiansRaw: [],
			linksRaw: [],
		};
	}

	const [
		studentsRaw,
		linksRaw,
	] = await Promise.all([
		listAllEntityPagesByIds(query => client.entities.students.list(query), studentIds),
		listAllEntityPagesForIdFilters(
			query => client.entities.guardianLinks.list(query),
			[{ field: 'studentId', ids: studentIds }],
		),
	]);

	const guardianIds = uniqueIds(linksRaw.map(link => link.guardianId));
	const guardiansRaw = await listAllEntityPagesByIds(
		query => client.entities.guardians.list(query),
		guardianIds,
	);

	return {
		studentsRaw,
		enrollmentsRaw,
		guardiansRaw,
		linksRaw,
	};
}

async function fetchClassRosterMetricsSources(
	client: SchoolClient,
	studentIds: readonly string[],
	classScope: { classGroupId: string; periodId: string },
): Promise<StudentMetricsSources> {
	const [attendanceRaw, assessmentsRaw] = await Promise.all([
		listAllEntityPagesForIdFilters(
			query => client.entities.attendance.list(query),
			[{ field: 'studentId', ids: studentIds }],
		),
		classScope.periodId
			? listAllEntityPages(query => client.entities.assessments.list(query), {
					baseQuery: assessmentsForClassPeriod(classScope.classGroupId, classScope.periodId),
				})
			: Promise.resolve([]),
	]);
	const assessmentIds = uniqueIds(assessmentsRaw.map(assessment => assessment.id));
	const resultsRaw = await listAllEntityPagesForIdFilters(
		query => client.entities.assessmentResults.list(query),
		[
			{ field: 'assessmentId', ids: assessmentIds },
			{ field: 'studentId', ids: studentIds },
		],
	);

	return {
		attendanceRaw,
		assessmentsRaw,
		resultsRaw,
	};
}

async function fetchSchoolRosterMetricsSources(
	client: SchoolClient,
	studentIds: readonly string[],
): Promise<StudentMetricsSources> {
	const [attendanceRaw, resultsRaw] = await Promise.all([
		listAllEntityPagesForIdFilters(
			query => client.entities.attendance.list(query),
			[{ field: 'studentId', ids: studentIds }],
		),
		listAllEntityPagesForIdFilters(
			query => client.entities.assessmentResults.list(query),
			[{ field: 'studentId', ids: studentIds }],
		),
	]);
	const assessmentIds = uniqueIds(resultsRaw.map(result => result.assessmentId));
	const assessmentsRaw = await listAllEntityPagesByIds(
		query => client.entities.assessments.list(query),
		assessmentIds,
	);

	return {
		attendanceRaw,
		assessmentsRaw,
		resultsRaw,
	};
}

async function fetchStudentMetricsSources(
	client: SchoolClient,
	studentIds: readonly string[],
	classScope?: { classGroupId: string; periodId: string },
): Promise<StudentMetricsSources> {
	if (studentIds.length === 0) {
		return emptyStudentMetricsSources();
	}

	if (classScope) {
		return fetchClassRosterMetricsSources(client, studentIds, classScope);
	}

	return fetchSchoolRosterMetricsSources(client, studentIds);
}

export function mapPeopleData(
	sources: PeopleSources,
	metrics: StudentMetricsSources = {
		attendanceRaw: [],
		assessmentsRaw: [],
		resultsRaw: [],
	},
): PeopleData {
	const guardians = mapGuardians(sources.guardiansRaw, sources.linksRaw);
	const students = mapStudents(sources, metrics);

	return { students, guardians };
}

export function mapStudents(
	sources: PeopleSources,
	metrics: StudentMetricsSources = {
		attendanceRaw: [],
		assessmentsRaw: [],
		resultsRaw: [],
	},
): Student[] {
	const { studentsRaw, enrollmentsRaw, guardiansRaw, linksRaw } = sources;
	const assessmentsById = new Map(metrics.assessmentsRaw.map(assessment => [assessment.id, assessment]));

	const activeByStudent = groupRows(enrollmentsRaw.filter(row => row.status === 'active'), row => row.studentId);
	const linksByStudent = groupRows(linksRaw, row => row.studentId);
	const guardiansById = new Map(guardiansRaw.map(row => [row.id, row]));
	const attendanceByStudent = groupRows(metrics.attendanceRaw, row => row.studentId);
	const resultsByStudent = groupRows(metrics.resultsRaw, row => row.studentId);

	return studentsRaw.map((student) => {
		const activeEnrollment = activeByStudent.get(student.id)?.[0];
		const classId = activeEnrollment?.classGroupId ?? '';
		const link = linksByStudent.get(student.id)?.[0];
		const guardian = link && guardiansById.get(link.guardianId);
		const average = computeStudentAverage(resultsByStudent.get(student.id) ?? [], assessmentsById);

		return {
			id: student.id,
			firstName: student.firstName ?? null,
			lastName: student.lastName ?? null,
			sourceFullName: student.sourceFullName ?? null,
			globalIdentifier: student.globalIdentifier ?? null,
			placeOfBirth: student.placeOfBirth ?? null,
			nationality: student.nationality ?? null,
			enrollmentDate: formatDateInput(student.enrollmentDate) || null,

			classId,
			enrollmentId: activeEnrollment?.id,
			name: `${student.firstName} ${student.lastName}`,
			initials: initialsFor(student.firstName, student.lastName),
			photoUrl: student.photoUrl ?? null,
			photoAttachmentId: student.photoAttachmentId ?? null,
			email: '',
			birthdate: formatDateInput(student.birthDate),
			identifier: student.identifier ?? null,
			gender: student.gender ?? null,
			guardian: guardianDisplayName(guardian),
			attendance: computeAttendancePercent(attendanceByStudent.get(student.id) ?? []),
			average,
			status: mapStudentApiStatus(student.status),
			academicBadge: mapStudentAcademicBadge(average),
			subjectId: student.subjectId ?? null,
		};
	});
}

export function mapGuardians(
	guardiansRaw: GuardianRaw[],
	linksRaw: GuardianLinkRaw[],
): Guardian[] {
	const linksByGuardian = groupRows(linksRaw, row => row.guardianId);
	return guardiansRaw.map((guardian) => {
		const guardianLinks = linksByGuardian.get(guardian.id) ?? [];
		const primaryLink = guardianLinks.find(link => link.isPrimary) ?? guardianLinks[0];
		const email = guardian.email
			?? '';
		const phone = guardian.phone
			?? '';

		return {
			id: guardian.id,
			firstName: guardian.firstName ?? null,
			lastName: guardian.lastName ?? null,
			sourceFullName: guardian.sourceFullName ?? null,
			occupation: guardian.occupation ?? null,
			identifier: guardian.identifier ?? null,
			alternativePhone: guardian.alternativePhone,
			emailNotificationsEnabled: guardian.emailNotificationsEnabled,
			smsNotificationsEnabled: guardian.smsNotificationsEnabled,
			pushNotificationsEnabled: guardian.pushNotificationsEnabled,
			hasAccess: guardian.hasAccess,
			links: guardianLinks,
			name: `${guardian.firstName} ${guardian.lastName}`,
			initials: initialsFor(guardian.firstName, guardian.lastName),
			photoUrl: guardian.photoUrl ?? null,
			relation: mapGuardianRelation(primaryLink),
			email,
			phone,
			studentIds: guardianLinks.map(link => link.studentId),
			preferredContact: mapPreferredContact(guardian),
			subjectId: guardian.subjectId ?? null,
		};
	});
}

export async function loadPeopleData(client: SchoolClient, schoolId: string): Promise<PeopleData> {
	const sources = await fetchPeopleSources(client, schoolId);
	const studentIds = uniqueIds(sources.studentsRaw.map(student => student.id));
	const metrics = await fetchStudentMetricsSources(client, studentIds);
	return mapPeopleData(sources, metrics);
}

export async function loadPeopleDataPage(
	client: SchoolClient,
	request: PeoplePageRequest,
): Promise<PaginatedPeopleData> {
	const sources = await fetchPeopleSourcesPageWithMetrics(client, request);
	const { metrics } = sources;
	const data = mapPeopleData(sources, metrics);
	return { ...data, totalStudents: sources.totalStudents };
}

export async function loadGuardiansPeopleData(client: SchoolClient, schoolId: string): Promise<PeopleData> {
	const sources = await fetchGuardiansPeopleSources(client, schoolId);
	return mapPeopleData(sources);
}

export async function loadGuardiansPeopleDataPage(
	client: SchoolClient,
	request: PeoplePageRequest,
): Promise<PaginatedGuardiansData> {
	const sources = await fetchGuardiansPeopleSourcesPage(client, request);
	const data = mapPeopleData(sources);
	return { ...data, totalGuardians: sources.totalGuardians };
}

export async function loadClassPeopleData(
	client: SchoolClient,
	classGroupId: string,
	periodId: string,
): Promise<PeopleData> {
	const sources = await fetchClassPeopleSources(client, classGroupId);
	const studentIds = uniqueIds(sources.studentsRaw.map(student => student.id));
	const metrics = await fetchStudentMetricsSources(client, studentIds, { classGroupId, periodId });
	return mapPeopleData(sources, metrics);
}

function isMissingEntityError(error: unknown): boolean {
	return error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404);
}

export async function fetchStudentById(
	client: SchoolClient,
	studentId: string,
	classScope?: { classGroupId: string; periodId: string },
	signal?: AbortSignal,
): Promise<Student | null> {
	try {
		if (workspaceQuery('student')) {
			const { profile } = await client.queries.getStudentProfile({ studentId, classScope }, { signal });
			if (!profile)
				return null;
			const [student] = mapStudents({ studentsRaw: [profile.student], enrollmentsRaw: [], guardiansRaw: [], linksRaw: [] });
			return {
				...student,
				classId: profile.classId,
				enrollmentId: profile.enrollmentId,
				guardian: guardianDisplayName(profile.guardian),
				average: profile.average,
				academicBadge: mapStudentAcademicBadge(profile.average),
				attendance: profile.attendance,
			};
		}
		const studentsRaw = await client.entities.students.list(entitiesByIds([studentId]));
		const studentRaw = studentsRaw?.[0];
		if (!studentRaw) {
			return null;
		}

		// Placement/relationships are independent drawer sections; their failures cannot erase student identity.
		const [enrollmentsRaw, linksRaw] = await Promise.all([
			client.entities.enrollments.list(enrollmentsForStudents([studentId])).catch(() => []),
			client.entities.guardianLinks.list(guardianLinksForStudents([studentId])).catch(() => []),
		]);
		const guardianIds = uniqueIds((linksRaw ?? []).map(link => link.guardianId));
		const guardiansRaw = guardianIds.length > 0
			? await client.entities.guardians.list(guardiansByIds(guardianIds)).catch(() => [])
			: [];
		const classEnrollments = classScope ? enrollmentsRaw?.filter(row => row.status === 'active' && row.classGroupId === classScope.classGroupId) : undefined;
		let metrics: StudentMetricsSources = {
			attendanceRaw: [],
			assessmentsRaw: [],
			resultsRaw: [],
		};
		try {
			metrics = await fetchStudentMetricsSources(client, [studentId], classEnrollments?.length ? classScope : undefined);
		}
		catch (error) {
			if (!isMissingEntityError(error)) {
				throw error;
			}
		}
		const sources: PeopleSources = {
			studentsRaw: [studentRaw],
			enrollmentsRaw: classEnrollments?.length ? classEnrollments : enrollmentsRaw ?? [],
			guardiansRaw: guardiansRaw ?? [],
			linksRaw: linksRaw ?? [],
		};
		return mapStudents(sources, metrics)[0] ?? null;
	}
	catch (error) {
		if (isMissingEntityError(error)) {
			return null;
		}
		throw error;
	}
}

export async function fetchGuardianById(
	client: SchoolClient,
	guardianId: string,
): Promise<Guardian | null> {
	try {
		if (workspaceQuery('guardian')) {
			const { guardian, links } = await client.queries.getGuardianProfile({ guardianId });
			return guardian ? mapGuardians([guardian], links)[0] ?? null : null;
		}
		const guardianRaw = await client.entities.guardians.get(guardianId);
		const linksRaw = await client.entities.guardianLinks.list(
			guardianLinksForGuardians([guardianId]),
		);
		return mapGuardians([guardianRaw], linksRaw ?? [])[0] ?? null;
	}
	catch (error) {
		if (isMissingEntityError(error)) {
			return null;
		}
		throw error;
	}
}
