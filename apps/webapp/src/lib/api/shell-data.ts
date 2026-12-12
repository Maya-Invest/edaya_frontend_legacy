import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type {
	AcademicPeriod,
	AcademicYear,
	AcademicYearStatus,
	ClassNode,
	GradeLevel,
	HierarchyGroup,
	PeriodDefinition,
	School,
} from '$lib/types/school';
import { buildClassHierarchy } from '$lib/academic/hierarchy';
import { listAllEntityPages, schoolScopedEntityList, schoolWideEntityList } from '$lib/api/entity-list-filters';
import { mapSchoolFromApi } from '$lib/api/school-data';
import { ApiError } from '@maya-invest/edaya-api-client';
import { contextQuery, workspaceQuery } from './performance';

type SchoolClient = ReturnType<typeof getBrowserSchoolClient>;

const SHELL_ACADEMIC_STRUCTURE_SCOPE
	= 'Shell bootstrap loads school-wide academic structure selectors (school, years, periods, grade levels, classes).';

export interface AppShellData {
	schools: School[];
	academicYears: AcademicYear[];
	academicPeriods: AcademicPeriod[];
	gradeLevels: GradeLevel[];
	periodDefinitions: PeriodDefinition[];
	classes: ClassNode[];
	hierarchy: HierarchyGroup[];
	studentCount: number;
	guardianCount: number;
	staffCount: number;
	teacherCount: number;
}

interface AppShellCounts {
	activeEnrollmentCountsByClass: Record<string, number>;
	studentCount: number;
	guardianCount: number;
	staffCount: number;
	teacherCount: number;
}

function emptyAppShellCounts(): AppShellCounts {
	return {
		activeEnrollmentCountsByClass: {},
		studentCount: 0,
		guardianCount: 0,
		staffCount: 0,
		teacherCount: 0,
	};
}

function emptyAppShellData(): AppShellData {
	return {
		schools: [],
		academicYears: [],
		academicPeriods: [],
		gradeLevels: [],
		periodDefinitions: [],
		classes: [],
		hierarchy: [],
		studentCount: 0,
		guardianCount: 0,
		staffCount: 0,
		teacherCount: 0,
	};
}

export async function fetchActiveEnrollmentCountsByClass(
	client: SchoolClient,
	classGroupIds: readonly string[],
	schoolId?: string,
): Promise<Record<string, number>> {
	if (classGroupIds.length === 0) {
		return {};
	}

	try {
		const counts = await client.queries.getAppShellCounts({
			schoolId: schoolId ?? '',
			classGroupIds: [...classGroupIds],
		});
		return counts.activeEnrollmentCountsByClass;
	}
	catch (error) {
		if (error instanceof ApiError && (error.status === 403 || error.status === 401)) {
			return {};
		}
		if (error instanceof TypeError) {
			return {};
		}
		throw error;
	}
}

async function safeAppShellCounts(
	client: SchoolClient,
	schoolId: string,
	classGroupIds: readonly string[],
): Promise<AppShellCounts> {
	try {
		return await client.queries.getAppShellCounts({
			schoolId,
			classGroupIds: [...classGroupIds],
		}) as AppShellCounts;
	}
	catch (error) {
		if (error instanceof ApiError && (error.status === 403 || error.status === 401)) {
			return emptyAppShellCounts();
		}
		throw error;
	}
}

async function safeEntityList<T>(load: () => Promise<T[] | null | undefined>): Promise<T[]> {
	try {
		return (await load()) ?? [];
	}
	catch (error) {
		if (error instanceof ApiError && (error.status === 403 || error.status === 401)) {
			return [];
		}
		throw error;
	}
}

function schoolCatalogPages<T>(
	list: (query: ReturnType<typeof schoolScopedEntityList>) => Promise<T[] | null | undefined>,
	schoolId: string,
) {
	return listAllEntityPages(query => list(query), {
		baseQuery: schoolScopedEntityList(schoolId),
	});
}

const ACADEMIC_YEAR_STATUSES: ReadonlySet<AcademicYearStatus> = new Set(['draft', 'published', 'archived']);

function mapAcademicYearStatus(status: unknown): AcademicYearStatus {
	if (typeof status === 'string' && ACADEMIC_YEAR_STATUSES.has(status as AcademicYearStatus)) {
		return status as AcademicYearStatus;
	}
	return 'draft';
}

function mapAcademicYearFromApi(year: {
	id: string;
	schoolId: string;
	name: string;
	startDate: unknown;
	endDate: unknown;
	status?: unknown;
	shortName?: string;
}): AcademicYear {
	return {
		id: year.id,
		schoolId: year.schoolId,
		label: year.name,
		shortName: year.shortName,
		startDate: typeof year.startDate === 'string' ? year.startDate : String(year.startDate),
		endDate: typeof year.endDate === 'string' ? year.endDate : String(year.endDate),
		status: mapAcademicYearStatus(year.status),
	};
}

export async function fetchSchoolYears(client: SchoolClient, schoolId: string): Promise<AcademicYear[]> {
	const years = await schoolCatalogPages(query => client.entities.academicYears.list(query), schoolId);
	return years.map(mapAcademicYearFromApi);
}

export async function fetchAcademicContext(client: SchoolClient, schoolId: string) {
	const raw = contextQuery ? await client.queries.getAcademicContext({ schoolId }) : undefined;
	const [schoolRaw, yearsRaw, periodsRaw] = raw
		? [raw.school, raw.years, raw.periods] as const
		: await Promise.all([
				client.entities.schools.get(schoolId).catch((error: unknown) => {
					if (error instanceof ApiError && [401, 403, 404].includes(error.status))
						return null;
					throw error;
				}),
				safeEntityList(() => schoolCatalogPages(query => client.entities.academicYears.list(query), schoolId)),
				safeEntityList(() => schoolCatalogPages(query => client.entities.academicPeriods.list(query), schoolId)),
			]);
	const schools: School[] = schoolRaw?.id && schoolRaw.name
		? [mapSchoolFromApi(schoolRaw)]
		: [];
	const academicYears: AcademicYear[] = (yearsRaw ?? []).map(mapAcademicYearFromApi);
	const academicPeriods: AcademicPeriod[] = (periodsRaw ?? []).map((p) => {
		return {
			id: p.id,
			schoolId: p.schoolId,
			academicYearId: p.academicYearId,
			type: p.type,
			label: p.name,
			shortName: p.shortName,
			range: p.name.includes('1') ? 'Sep — Dec' : p.name.includes('2') ? 'Jan — Apr' : 'May — Jul',
			startDate: typeof p.startDate === 'string' ? p.startDate : String(p.startDate),
			endDate: typeof p.endDate === 'string' ? p.endDate : String(p.endDate),
			status: p.isPublished ? 'published' as const : 'draft' as const,
		};
	});
	return { schools, academicYears, academicPeriods };
}

export type AcademicCatalog = Awaited<ReturnType<typeof fetchAcademicContext>>;

export type ShellSection = 'grades' | 'definitions' | 'classes' | 'counts';
export type ReadSection = <T>(key: ShellSection, read: () => Promise<T>) => Promise<T>;

async function fetchSupplementalShellForSchool(
	client: SchoolClient,
	schoolId: string,
	catalog?: AcademicCatalog,
	section: ReadSection = (_, read) => read(),
): Promise<AppShellData | null> {
	const { schools, academicYears, academicPeriods } = catalog ?? await fetchAcademicContext(client, schoolId);
	// Lazily share only within this load. A retry gets a fresh request.
	let pending: ReturnType<typeof client.queries.getStaffShellSupplement> | undefined;
	const supplement = () => pending ??= client.queries.getStaffShellSupplement({ schoolId });
	const combined = workspaceQuery('shell');
	const grades = section('grades', () => combined ? supplement().then(data => data.grades) : safeEntityList(() => schoolCatalogPages(query => client.entities.gradeLevels.list(query), schoolId)));
	const definitions = section('definitions', () => combined ? supplement().then(data => data.definitions) : safeEntityList(() => schoolCatalogPages(query => client.entities.periodDefinitions.list(query), schoolId)));
	const groups = section('classes', () => combined ? supplement().then(data => data.classes) : safeEntityList(() => schoolCatalogPages(query => client.entities.classGroups.list(query), schoolId)));
	const counts = groups.then(rows => section('counts', () => combined ? supplement().then(data => data.counts) : safeAppShellCounts(client, schoolId, rows.map(row => row.id))));
	const [gradeLevelsRaw, periodDefsRaw, classGroupsRaw, totals] = await Promise.all([grades, definitions, groups, counts]);
	const periodDefinitions: PeriodDefinition[] = (periodDefsRaw ?? []).map(def => ({
		id: def.id,
		schoolId: def.schoolId,
		academicYearId: def.academicYearId,
		label: def.name,
		shortName: def.shortName,
		dayOfWeek: def.dayOfWeek,
		order: def.order,
		startTime: def.startTime,
		endTime: def.endTime,
		isBreak: def.isBreak ?? false,
		isTeachingSlot: def.isTeachingSlot ?? !def.isBreak,
	}));
	const gradeLevels: GradeLevel[] = (gradeLevelsRaw ?? []).map(gl => ({
		id: gl.id,
		gradingPolicies: gl.gradingPolicies,
		schoolId: gl.schoolId,
		name: gl.name,
		shortName: gl.shortName ?? gl.name,
		cycle: gl.cycle ?? '',
		order: gl.order,
	}));
	const { classesList, shellCounts } = await resolveClasses(gradeLevels, classGroupsRaw, totals);
	const studentCountByClass = shellCounts.activeEnrollmentCountsByClass;
	const hierarchy = buildClassHierarchy(classesList, gradeLevels);
	const activeStudentCount = Object.values(studentCountByClass).reduce((total, count) => total + count, 0);

	return {
		schools,
		academicYears,
		academicPeriods,
		gradeLevels,
		periodDefinitions,
		classes: classesList,
		hierarchy,
		studentCount: shellCounts.studentCount || activeStudentCount,
		guardianCount: shellCounts.guardianCount,
		staffCount: shellCounts.staffCount,
		teacherCount: shellCounts.teacherCount ?? 0,
	};
}

function resolveClasses(gradeLevels: GradeLevel[], classGroupsRaw: import('./schema').components['schemas']['ClassGroup'][], shellCounts: AppShellCounts) {
	const studentCountByClass = shellCounts.activeEnrollmentCountsByClass;
	const classesList: ClassNode[] = (classGroupsRaw ?? []).map((cg) => {
		const gradeLevel = gradeLevels.find(gl => gl.id === cg.gradeLevelId);
		return {
			id: cg.id,
			schoolId: cg.schoolId,
			academicYearId: cg.academicYearId,
			gradeLevelId: cg.gradeLevelId,
			name: cg.name,
			shortName: cg.shortName,
			level: gradeLevel?.cycle ?? '',
			studentCount: studentCountByClass[cg.id] ?? 0,
			capacity: cg.capacity ?? null,
			attendanceMode: cg.attendanceMode ?? 'session',
			homeroomStaffId: cg.homeroomStaffId ?? null,
		};
	});
	return { classesList, shellCounts };
}

export async function refreshClassCatalog(client: SchoolClient, schoolId: string, levels: GradeLevel[], classId: string) {
	const group = await client.entities.classGroups.get(classId);
	if (!group || group.schoolId !== schoolId)
		throw new Error('Class unavailable in the active school');
	return resolveClasses(levels, [group], await safeAppShellCounts(client, schoolId, [classId]));
}

export interface FetchAppShellDataOptions {
	catalog?: AcademicCatalog;
	section?: ReadSection;
	/** Session school — when set, shell loads are school-scoped (avoids multi-tenant list 403s). */
	fallbackSchoolId?: string | null;
}

export async function fetchAppShellData(
	client: SchoolClient,
	options: FetchAppShellDataOptions = {},
): Promise<AppShellData> {
	// Prefer school-scoped reads when the session already knows its school.
	// Unscoped `{}` lists return every tenant row, then fail ensureEntitiesTenant (403)
	// as soon as the local DB has more than one school (seed + onboarding).
	const scopedSchoolId = options.fallbackSchoolId?.trim() || null;
	if (scopedSchoolId) {
		const scoped = await fetchSupplementalShellForSchool(client, scopedSchoolId, options.catalog, options.section);
		return scoped ?? emptyAppShellData();
	}

	const [
		schoolsRaw,
		yearsRaw,
		periodsRaw,
		gradeLevelsRaw,
		periodDefsRaw,
		classGroupsRaw,
	] = await Promise.all([
		safeEntityList(() => listAllEntityPages(
			query => client.entities.schools.list(query),
			{ baseQuery: schoolWideEntityList(SHELL_ACADEMIC_STRUCTURE_SCOPE) },
		)),
		safeEntityList(() => listAllEntityPages(
			query => client.entities.academicYears.list(query),
			{ baseQuery: schoolWideEntityList(SHELL_ACADEMIC_STRUCTURE_SCOPE) },
		)),
		safeEntityList(() => listAllEntityPages(
			query => client.entities.academicPeriods.list(query),
			{ baseQuery: schoolWideEntityList(SHELL_ACADEMIC_STRUCTURE_SCOPE) },
		)),
		safeEntityList(() => listAllEntityPages(
			query => client.entities.gradeLevels.list(query),
			{ baseQuery: schoolWideEntityList(SHELL_ACADEMIC_STRUCTURE_SCOPE) },
		)),
		safeEntityList(() => listAllEntityPages(
			query => client.entities.periodDefinitions.list(query),
			{ baseQuery: schoolWideEntityList(SHELL_ACADEMIC_STRUCTURE_SCOPE) },
		)),
		safeEntityList(() => listAllEntityPages(
			query => client.entities.classGroups.list(query),
			{ baseQuery: schoolWideEntityList(SHELL_ACADEMIC_STRUCTURE_SCOPE) },
		)),
	]);

	const classGroupIds = (classGroupsRaw ?? []).map(classGroup => classGroup.id);
	const schoolId = (schoolsRaw ?? []).find(school => school?.id)?.id ?? '';
	const shellCounts = schoolId
		? await safeAppShellCounts(client, schoolId, classGroupIds)
		: emptyAppShellCounts();
	const studentCountByClass = shellCounts.activeEnrollmentCountsByClass;

	const schools: School[] = (schoolsRaw ?? [])
		.filter((school): school is NonNullable<typeof schoolsRaw[number]> & { id: string; name: string } =>
			Boolean(school?.id && school?.name))
		.map(s => mapSchoolFromApi(s));

	const academicYears: AcademicYear[] = (yearsRaw ?? []).map(mapAcademicYearFromApi);

	const periodDefinitions: PeriodDefinition[] = (periodDefsRaw ?? []).map(def => ({
		id: def.id,
		schoolId: def.schoolId,
		academicYearId: def.academicYearId,
		label: def.name,
		shortName: def.shortName,
		dayOfWeek: def.dayOfWeek,
		order: def.order,
		startTime: def.startTime,
		endTime: def.endTime,
		isBreak: def.isBreak ?? false,
		isTeachingSlot: def.isTeachingSlot ?? !def.isBreak,
	}));

	const academicPeriods: AcademicPeriod[] = (periodsRaw ?? []).map((p) => {
		return {
			id: p.id,
			schoolId: p.schoolId,
			academicYearId: p.academicYearId,
			type: p.type,
			label: p.name,
			shortName: p.shortName,
			range: p.name.includes('1') ? 'Sep — Dec' : p.name.includes('2') ? 'Jan — Apr' : 'May — Jul',
			startDate: typeof p.startDate === 'string' ? p.startDate : String(p.startDate),
			endDate: typeof p.endDate === 'string' ? p.endDate : String(p.endDate),
			status: p.isPublished ? 'published' as const : 'draft' as const,
		};
	});

	const gradeLevels: GradeLevel[] = (gradeLevelsRaw ?? []).map(gl => ({
		id: gl.id,
		gradingPolicies: gl.gradingPolicies,
		schoolId: gl.schoolId,
		name: gl.name,
		shortName: gl.shortName ?? gl.name,
		cycle: gl.cycle ?? '',
		order: gl.order,
	}));

	const classesList: ClassNode[] = (classGroupsRaw ?? []).map((cg) => {
		const gradeLevel = gradeLevels.find(gl => gl.id === cg.gradeLevelId);
		return {
			id: cg.id,
			schoolId: cg.schoolId,
			academicYearId: cg.academicYearId,
			gradeLevelId: cg.gradeLevelId,
			name: cg.name,
			shortName: cg.shortName,
			level: gradeLevel?.cycle ?? '',
			studentCount: studentCountByClass[cg.id] ?? 0,
			capacity: cg.capacity ?? null,
			attendanceMode: cg.attendanceMode ?? 'session',
			homeroomStaffId: cg.homeroomStaffId ?? null,
		};
	});

	const hierarchy = buildClassHierarchy(classesList, gradeLevels);
	const activeStudentCount = Object.values(studentCountByClass).reduce((total, count) => total + count, 0);

	return {
		schools,
		academicYears,
		academicPeriods,
		gradeLevels,
		periodDefinitions,
		classes: classesList,
		hierarchy,
		studentCount: shellCounts.studentCount || activeStudentCount,
		guardianCount: shellCounts.guardianCount,
		staffCount: shellCounts.staffCount,
		teacherCount: shellCounts.teacherCount ?? 0,
	};
}
