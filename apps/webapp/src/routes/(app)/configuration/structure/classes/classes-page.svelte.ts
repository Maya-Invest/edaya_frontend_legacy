import type { components } from '$lib/api/schema';
import type {
	PermissionCatalogEntry,
} from '$lib/api/staff-permission-assignments-data';
import type { ClassSubjectInstructorSources, TeacherNameLookup } from '$lib/api/teacher-display';
import type { ClassAttendanceMode, ClassNode, StaffMember } from '$lib/types/school';
import type { ClassesPageSlice } from './lib/classes-helpers';
import { academicContext } from '$lib/academic/context.svelte';
import { createStaffAssignmentPayload } from '$lib/api/mutations/staff-assignments.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { fetchHomeroomTeacherSources } from '$lib/api/teacher-display';
import { refreshClasses } from '$lib/auth/bootstrap-app';
import { authSession } from '$lib/auth/session.svelte';
import { mergeById } from '$lib/detail-data/seed-policies';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { appGoto } from '$lib/navigation/app-navigation';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { getContext, setContext } from 'svelte';
import {
	readClassGroupsListFilters,
	writeClassGroupsListFilters,
} from './lib/class-groups-list-filters';
import { classGroupIdFromUrl } from './lib/classes-helpers';
import {
	ensureClassGroupDrawerSelection,
	fetchClassGroupStaffAssignments,
	fetchPermissionCatalogEntries,
	fetchStaffDirectory,
	fetchTeachersDirectory,
	loadClassesSlice,
	queryClassesListPage,
	queryClassGroupProfile,
} from './lib/classes-queries';
import { runClassesRouteMutation } from './lib/classes-route-mutation';

type StaffAssignment = components['schemas']['StaffAssignment'];

const CLASSES_VERSION_FAMILIES = ['teachers', 'staff'] as const;

const CLASSES_PAGE_STATE_KEY = Symbol('classes-page-state');

export type { ClassesPageSlice };

function schoolId(): string {
	return authSession.schoolId ?? academicContext.schools[0]?.id ?? '';
}

export class ClassesPageState {
	slice = $state<ClassesPageSlice | null>(null);
	staff = $state<StaffMember[]>([]);
	teachers = $state<TeacherNameLookup[]>([]);
	staffAssignments = $state<StaffAssignment[]>([]);
	permissionCatalog = $state<PermissionCatalogEntry[]>([]);
	selectedResolving = $state(false);
	profileTeacherSources = $state<Pick<ClassSubjectInstructorSources, 'teachersRaw' | 'teacherAssignmentsRaw'>>({ teachersRaw: [], teacherAssignmentsRaw: [] });
	profileClassGroupId = $state<string | null>(null);
	private profileLoadVersion = 0;

	readonly filters: ListFiltersState<{ q: string; gradeLevel: string }>;

	private readonly versions = new RouteVersionSnapshot(CLASSES_VERSION_FAMILIES);

	constructor(private readonly getUrl: () => URL) {
		this.filters = new ListFiltersState(
			{
				getUrl,
				write: writeClassGroupsListFilters,
				goto: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
			},
			() => readClassGroupsListFilters(getUrl()),
		);
	}

	applySlice(data: ClassesPageSlice) {
		this.slice = data;
		this.versions.markLoaded();
	}

	clear() {
		this.slice = null;
		this.profileLoadVersion++;
		this.profileClassGroupId = null;
		this.profileTeacherSources = { teachersRaw: [], teacherAssignmentsRaw: [] };
	}

	get selectedId() {
		return classGroupIdFromUrl(this.getUrl());
	}

	get selected() {
		const id = this.selectedId;
		if (!id) {
			return undefined;
		}
		return this.classGroupById(id);
	}

	classGroupById(id: string): ClassNode | undefined {
		return academicContext.classes.find(entry => entry.id === id);
	}

	staffAssignmentsForClassGroup(classGroupId: string): StaffAssignment[] {
		return this.staffAssignments.filter(
			row => row.classGroupId === classGroupId && !row.classSubjectId,
		);
	}

	seedStaff(members: StaffMember[]) {
		this.staff = mergeById(this.staff, members);
	}

	mergeStaffAssignments(rows: readonly StaffAssignment[]) {
		this.staffAssignments = mergeById(this.staffAssignments, rows);
	}

	upsertStaffAssignment(row: StaffAssignment) {
		this.staffAssignments = mergeById(this.staffAssignments, [row]);
	}

	removeStaffAssignment(id: string) {
		this.staffAssignments = this.staffAssignments.filter(row => row.id !== id);
	}

	seedPermissionCatalog(catalog: PermissionCatalogEntry[]) {
		this.permissionCatalog = catalog;
	}

	queryListPage() {
		return queryClassesListPage(this);
	}

	queryProfile() {
		return queryClassGroupProfile(this);
	}

	async loadProfileTeachers(classGroupId: string) {
		const version = ++this.profileLoadVersion;
		this.profileTeacherSources = { teachersRaw: [], teacherAssignmentsRaw: [] };
		this.profileClassGroupId = null;
		const classGroup = this.classGroupById(classGroupId);
		if (!classGroup)
			return;
		const sources = await fetchHomeroomTeacherSources(getBrowserSchoolClient(), classGroupId, classGroup.academicYearId);
		if (version !== this.profileLoadVersion)
			return;
		this.profileTeacherSources = sources;
		this.profileClassGroupId = classGroupId;
		this.versions.markLoaded();
	}

	async refreshSlice() {
		const data = await loadClassesSlice();
		if (this.profileClassGroupId && this.selectedId)
			await this.loadProfileTeachers(this.selectedId);
		this.applySlice(data);
	}

	async invalidateIfStale() {
		if (!this.versions.isStale()) {
			return;
		}
		await this.refreshSlice();
	}

	async loadStaffDirectory() {
		const members = await fetchStaffDirectory();
		this.seedStaff(members);
	}

	async loadTeachersDirectory() {
		const rows = await fetchTeachersDirectory();
		this.teachers = rows
			.filter(teacher => teacher.isActive)
			.map(teacher => ({
				id: teacher.id,
				firstName: teacher.firstName,
				lastName: teacher.lastName,
				isActive: teacher.isActive,
			}))
			.sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, 'fr'));
	}

	async resolveHomeroomTeacherId(classGroupId: string, academicYearId: string): Promise<string> {
		const client = getBrowserSchoolClient();
		const sources = await fetchHomeroomTeacherSources(client, classGroupId, academicYearId);
		const active = sources.teacherAssignmentsRaw.find(
			row => row.kind === 'homeroom' && row.classGroupId === classGroupId && row.status === 'active',
		);
		return active?.teacherId ?? '';
	}

	async setHomeroomTeacher(input: {
		classGroupId: string;
		academicYearId: string;
		teacherId: string | null;
	}): Promise<boolean> {
		const client = getBrowserSchoolClient();
		const sources = await fetchHomeroomTeacherSources(client, input.classGroupId, input.academicYearId);
		const existing = sources.teacherAssignmentsRaw.filter(
			row => row.kind === 'homeroom' && row.classGroupId === input.classGroupId && row.status === 'active',
		);
		const desired = input.teacherId?.trim() || null;
		if (desired && existing.length === 1 && existing[0]?.teacherId === desired) {
			return true;
		}
		if (!desired && existing.length === 0) {
			return true;
		}
		const result = await runClassesRouteMutation({
			request: async () => {
				for (const row of existing) {
					if (row.teacherId !== desired) {
						await client.commands.removeTeacherAssignment({ teacherAssignmentId: row.id });
					}
				}
				if (desired && !existing.some(row => row.teacherId === desired)) {
					await client.commands.assignTeacher({
						id: crypto.randomUUID(),
						teacherId: desired,
						academicYearId: input.academicYearId,
						kind: 'homeroom',
						classGroupId: input.classGroupId,
						classSubjectId: null,
						responsibility: null,
						startsAt: null,
						endsAt: null,
						status: 'active',
					});
				}
				return true;
			},
			onSuccess: async () => {
				await this.loadProfileTeachers(input.classGroupId);
			},
		});
		return result !== null;
	}

	async loadDrawerData(classGroupId: string) {
		const [assignments, catalog] = await Promise.all([
			fetchClassGroupStaffAssignments(classGroupId),
			this.permissionCatalog.length > 0
				? Promise.resolve(this.permissionCatalog)
				: fetchPermissionCatalogEntries(),
		]);

		await this.loadStaffDirectory();
		this.mergeStaffAssignments(assignments ?? []);
		if (this.permissionCatalog.length === 0) {
			this.seedPermissionCatalog(catalog);
		}
	}

	async ensurePermissionCatalog(): Promise<void> {
		if (this.permissionCatalog.length > 0) {
			return;
		}
		const catalog = await fetchPermissionCatalogEntries();
		this.seedPermissionCatalog(catalog);
	}

	async ensureDrawerSelection(classGroupId: string): Promise<boolean> {
		return ensureClassGroupDrawerSelection(this, classGroupId);
	}

	async createClassGroup(input: {
		name: string;
		shortName?: string;
		gradeLevelId: string;
		capacity?: number | null;
		attendanceMode?: ClassAttendanceMode;
		homeroomStaffId?: string | null;
		successMessage?: string;
	}): Promise<boolean> {
		const client = getBrowserSchoolClient();
		const sid = schoolId();
		if (!sid) {
			return false;
		}

		const academicYearId = academicContext.resolveAcademicYearIdForApi();
		if (!academicYearId) {
			return false;
		}

		const id = crypto.randomUUID();
		const result = await runClassesRouteMutation({
			request: () => client.commands.createClassGroup({
				id,
				schoolId: sid,
				academicYearId,
				gradeLevelId: input.gradeLevelId,
				name: input.name.trim(),
				shortName: input.shortName,
				capacity: input.capacity ?? null,
				attendanceMode: input.attendanceMode ?? 'session',
				homeroomStaffId: input.homeroomStaffId ?? null,
			}),
			successMessage: input.successMessage,
			onSuccess: async () => {
				await refreshClasses(id);
				await this.refreshSlice();
			},
		});
		return result !== null;
	}

	async updateClassGroup(input: {
		classGroupId: string;
		name: string;
		shortName?: string;
		capacity?: number | null;
		attendanceMode?: ClassAttendanceMode;
		homeroomStaffId?: string | null;
		successMessage?: string;
	}): Promise<boolean> {
		const current = this.classGroupById(input.classGroupId);
		const client = getBrowserSchoolClient();
		if (!current) {
			return false;
		}

		const result = await runClassesRouteMutation({
			request: () => client.commands.updateClassGroupConfiguration({
				classGroupId: input.classGroupId,
				name: input.name.trim(),
				shortName: input.shortName,
				capacity: input.capacity !== undefined ? input.capacity : (current.capacity ?? null),
				attendanceMode: input.attendanceMode ?? current.attendanceMode,
				homeroomStaffId: input.homeroomStaffId !== undefined
					? input.homeroomStaffId
					: (current.homeroomStaffId ?? null),
			}),
			successMessage: input.successMessage,
			onSuccess: async () => {
				await refreshClasses(input.classGroupId);
				await this.refreshSlice();
			},
		});
		return result !== null;
	}

	async saveStaffAssignment(input: {
		assignment: StaffAssignment;
		successMessage?: string;
	}): Promise<boolean> {
		const client = getBrowserSchoolClient();
		const previous = this.staffAssignments.find(row => row.id === input.assignment.id);

		const result = await runClassesRouteMutation({
			request: () => client.commands.assignStaff(input.assignment),
			successMessage: input.successMessage,
			apply: () => this.upsertStaffAssignment(input.assignment),
			rollback: () => {
				if (previous) {
					this.upsertStaffAssignment(previous);
				}
				else {
					this.removeStaffAssignment(input.assignment.id);
				}
			},
		});
		return result !== null;
	}

	async deleteStaffAssignment(input: {
		id: string;
		successMessage?: string;
	}): Promise<boolean> {
		const client = getBrowserSchoolClient();
		const previous = this.staffAssignments.find(row => row.id === input.id);
		if (!previous) {
			return false;
		}

		const result = await runClassesRouteMutation({
			request: () => client.commands.removeStaffAssignment({ staffAssignmentId: input.id }),
			successMessage: input.successMessage,
			apply: () => this.removeStaffAssignment(input.id),
			rollback: () => this.upsertStaffAssignment(previous),
		});
		return result !== null;
	}

	buildStaffAssignmentPayload(input: {
		id: string;
		staffId: string;
		responsibility: string;
		permissions: StaffAssignment['permissions'];
		classGroupId: string;
	}): StaffAssignment {
		return createStaffAssignmentPayload(input);
	}
}

export function setClassesPageState(state: ClassesPageState) {
	setContext(CLASSES_PAGE_STATE_KEY, state);
}

export function getClassesPageState() {
	return getContext<ClassesPageState>(CLASSES_PAGE_STATE_KEY);
}
