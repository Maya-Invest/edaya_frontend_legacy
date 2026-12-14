import type { components } from '$lib/api/schema';
import type {
	PermissionCatalogEntry,
} from '$lib/api/staff-permission-assignments-data';
import type { ClassSubjectInstructorSources, TeacherNameLookup } from '$lib/api/teacher-display';
import type { ClassNode, StaffMember } from '$lib/types/school';
import type { ClassConfiguration, ClassDirectory } from './application/classes';
import type { ClassesPageSlice } from './lib/classes-helpers';
import { mergeById } from '$lib/detail-data/seed-policies';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { getContext, setContext } from 'svelte';
import { classConfiguration, homeroomAssignments, replaceHomeroom } from './application/classes';
import {
	readClassGroupsListFilters,
	writeClassGroupsListFilters,
} from './lib/class-groups-list-filters';
import { classGroupIdFromUrl } from './lib/classes-helpers';
import {
	ensureClassGroupDrawerSelection,
	loadClassesSlice,
	queryClassesListPage,
	queryClassGroupProfile,
} from './lib/classes-queries';

type StaffAssignment = components['schemas']['StaffAssignment'];

const CLASSES_VERSION_FAMILIES = ['teachers', 'staff'] as const;

const CLASSES_PAGE_STATE_KEY = Symbol('classes-page-state');

export type { ClassesPageSlice };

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

	private readonly configuration;
	private generation = 0;

	constructor(private readonly getUrl: () => URL, private readonly directory: ClassDirectory) {
		this.configuration = classConfiguration(directory.writes, () => this.identity(), () => this.refreshSlice());
		this.filters = new ListFiltersState(
			{
				getUrl,
				write: writeClassGroupsListFilters,
				goto: directory.navigate,
				manualDisposal: true,
			},
			() => readClassGroupsListFilters(getUrl()),
		);
	}

	applySlice(data: ClassesPageSlice) {
		this.slice = data;
		this.versions.markLoaded();
	}

	private identity() {
		return `${this.generation}:${this.directory.identity()}`;
	}

	private currentScope() {
		const scope = this.identity();
		return () => scope === this.identity();
	}

	get classCount() {
		return this.directory.classes.length;
	}

	dispose() {
		this.filters.dispose();
		this.clear();
	}

	clear() {
		this.generation++;
		this.staff = [];
		this.teachers = [];
		this.staffAssignments = [];
		this.permissionCatalog = [];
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
		return this.directory.classes.find(entry => entry.id === id);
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
		const current = this.currentScope();
		const sources = await this.directory.homeroom(classGroupId, classGroup.academicYearId);
		if (!current() || version !== this.profileLoadVersion)
			return;
		this.profileTeacherSources = sources;
		this.profileClassGroupId = classGroupId;
		this.versions.markLoaded();
	}

	async refreshSlice() {
		const current = this.currentScope();
		const data = await loadClassesSlice(this);
		if (this.profileClassGroupId && this.selectedId)
			await this.loadProfileTeachers(this.selectedId);
		if (current())
			this.applySlice(data);
	}

	async invalidateIfStale() {
		if (!this.versions.isStale()) {
			return;
		}
		await this.refreshSlice();
	}

	async loadStaffDirectory() {
		const current = this.currentScope();
		const members = await this.directory.staff();
		if (current())
			this.seedStaff(members);
	}

	async loadTeachersDirectory() {
		const current = this.currentScope();
		const rows = await this.directory.teachers();
		if (!current())
			return;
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
		const current = this.currentScope();
		const sources = await this.directory.homeroom(classGroupId, academicYearId);
		return current() ? homeroomAssignments(sources, classGroupId)[0]?.teacherId ?? '' : '';
	}

	async setHomeroomTeacher(input: {
		classGroupId: string;
		academicYearId: string;
		teacherId: string | null;
	}): Promise<boolean> {
		const current = this.currentScope();
		const sources = await this.directory.homeroom(input.classGroupId, input.academicYearId);
		if (!current())
			return false;
		return replaceHomeroom(this.directory.writes, homeroomAssignments(sources, input.classGroupId), input, current, () => this.loadProfileTeachers(input.classGroupId));
	}

	async loadDrawerData(classGroupId: string) {
		const current = this.currentScope();
		const [assignments, catalog] = await Promise.all([
			this.directory.assignments(classGroupId),
			this.permissionCatalog.length > 0
				? Promise.resolve(this.permissionCatalog)
				: this.directory.permissions(),
		]);

		if (!current())
			return;
		await this.loadStaffDirectory();
		if (!current())
			return;
		this.mergeStaffAssignments(assignments ?? []);
		if (this.permissionCatalog.length === 0) {
			this.seedPermissionCatalog(catalog);
		}
	}

	async ensurePermissionCatalog(): Promise<void> {
		if (this.permissionCatalog.length > 0) {
			return;
		}
		const current = this.currentScope();
		const catalog = await this.directory.permissions();
		if (current())
			this.seedPermissionCatalog(catalog);
	}

	async ensureDrawerSelection(classGroupId: string): Promise<boolean> {
		return ensureClassGroupDrawerSelection(this, classGroupId);
	}

	createClassGroup(input: ClassConfiguration & { gradeLevelId: string }) {
		return this.configuration.create(input);
	}

	updateClassGroup(input: ClassConfiguration & { classGroupId: string }) {
		return this.configuration.update(input, this.classGroupById(input.classGroupId));
	}

	async saveStaffAssignment(input: {
		assignment: StaffAssignment;
		successMessage?: string;
	}): Promise<boolean> {
		const current = this.currentScope();
		const previous = this.staffAssignments.find(row => row.id === input.assignment.id);

		const result = await this.directory.writes.mutate({
			current,
			request: () => this.directory.writes.assignStaff(input.assignment),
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
		return current() && result !== null;
	}

	async deleteStaffAssignment(input: {
		id: string;
		successMessage?: string;
	}): Promise<boolean> {
		const current = this.currentScope();
		const previous = this.staffAssignments.find(row => row.id === input.id);
		if (!previous) {
			return false;
		}

		const result = await this.directory.writes.mutate({
			current,
			request: () => this.directory.writes.removeStaff({ staffAssignmentId: input.id }),
			successMessage: input.successMessage,
			apply: () => this.removeStaffAssignment(input.id),
			rollback: () => this.upsertStaffAssignment(previous),
		});
		return current() && result !== null;
	}

	buildStaffAssignmentPayload(input: {
		id: string;
		staffId: string;
		responsibility: string;
		permissions: StaffAssignment['permissions'];
		classGroupId: string;
	}): StaffAssignment {
		return {
			...input,
			academicYearId: this.directory.yearId(),
			permissions: [...input.permissions],
			classSubjectId: null,
			lessonSessionId: null,
			assessmentId: null,
		};
	}
}

export function setClassesPageState(state: ClassesPageState) {
	setContext(CLASSES_PAGE_STATE_KEY, state);
}

export function getClassesPageState() {
	return getContext<ClassesPageState>(CLASSES_PAGE_STATE_KEY);
}
