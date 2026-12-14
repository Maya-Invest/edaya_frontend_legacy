import type { RenderedPermissionScope } from '$lib/api/permission-scope-labels';
import type { components } from '$lib/api/schema';
import type { PermissionCatalogEntry, StaffPermissionAssignmentView } from '$lib/api/staff-permission-assignments-data';
import type { StaffPermissionProfile, StaffPermissionProfileBinding } from '$lib/api/staff-permission-profiles-data';
import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { StaffListFilters } from '$lib/list/list-url-filters';
import type { StaffMember } from '$lib/types/school';
import type { StaffDirectory } from './application/directory';
import { DEFAULT_LIST_PAGE_SIZE } from '$lib/api/entity-list-filters';
import { permissionScopeKey } from '$lib/api/permission-scope-labels';
import { bindingsForStaff, customAssignmentsForStaff } from '$lib/api/staff-permission-profiles-data';
import { mergeById } from '$lib/detail-data/seed-policies';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { readStaffListFilters, writeStaffListFilters } from '$lib/list/list-url-filters';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { isPageQueryAbortError } from '$lib/queries/page-query-runtime';
import { StaffPermissionFormDataState } from '$lib/school/staff-permission-form-data-state.svelte';
import { getContext, setContext } from 'svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { summarizeBindings } from './application/directory';
import { createStaffService } from './application/staff';
import {
	filterStaffList,
	staffListUsesFullRoster,
} from './lib/staff-list-filters';
import { effectiveProfileScopes } from './lib/staff-permission-scopes';
import { ensureStaffDrawerSelection, querySchoolStaffPage } from './lib/staff-queries';
import { staffDetailIdFromUrl } from './lib/staff-selectors';

export const SCHOOL_STAFF_PAGE_SIZE = DEFAULT_LIST_PAGE_SIZE;

type StaffAssignment = components['schemas']['StaffAssignment'];
type ClassSubject = components['schemas']['ClassSubject'];

const STAFF_VERSION_FAMILIES = ['staff'] as const satisfies readonly EntityVersionKey[];

const STAFF_PAGE_STATE_KEY = Symbol('staff-page-state');

export class StaffPageState {
	readonly creationPermissionData: StaffPermissionFormDataState;

	staff = $state<StaffMember[]>([]);
	fullRosterStaff = $state<StaffMember[]>([]);
	staffAssignments = $state<StaffAssignment[]>([]);
	classSubjects = $state<ClassSubject[]>([]);
	staffPermissionAssignments = $state<StaffPermissionAssignmentView[]>([]);
	permissionCatalog = $state<PermissionCatalogEntry[]>([]);
	staffPermissionProfiles = $state<StaffPermissionProfile[]>([]);
	staffPermissionProfileBindings = $state<StaffPermissionProfileBinding[]>([]);
	staffPermissionScopeDefaults = $state<components['schemas']['StaffPermissionScopeDefaults'][]>([]);
	staffDefaultScopes(staffId: string) {
		return this.staffPermissionScopeDefaults.find(row => row.staffId === staffId && row.academicYearId === this.staffScope().academicYearId)?.scopes ?? [];
	}

	bindingScopeLabels = $state<Record<string, string>>({});
	defaultScopeLabels = $state<Record<string, RenderedPermissionScope>>({});

	staffDefaultScopeViews(staffId: string) {
		return this.staffDefaultScopes(staffId).map(scope => this.defaultScopeLabels[permissionScopeKey(scope)]).filter((scope): scope is RenderedPermissionScope => Boolean(scope));
	}

	profileEffectiveScopes(bindingId: string) {
		return effectiveProfileScopes(this.staffPermissionAssignments, bindingId);
	}

	staffPermissionDataKey = $state<string | null>(null);
	private permissionLoadVersion = 0;
	totalStaff = $state(0);
	listLoading = $state(false);
	listLoadingMore = $state(false);
	loadingFullRoster = $state(false);
	selectedResolving = $state(false);

	private listRequestVersion = 0;
	private controller?: AbortController;
	private detailController?: AbortController;
	// The URL can select a member outside the current search or page.
	private drawerMember = $state<{ scope: string; member: StaffMember }>();
	private pageIds = $state<string[]>([]);
	private committed = $state<StaffListFilters>();

	private async directoryPage(offset: number, signal: AbortSignal) {
		const filters = this.committed ?? readStaffListFilters(this.getUrl());
		return this.directory.page({
			q: filters.q.trim() || undefined,
			sort: (['roster', 'name', 'classes', 'role'] as const).find(column => column === filters.sort),
			sortDir: filters.sortDir === 'desc' ? 'desc' : 'asc',
			offset,
			limit: SCHOOL_STAFF_PAGE_SIZE,
		}, signal);
	}

	async exportMatches() {
		const signal = this.controller?.signal;
		if (!signal)
			throw new Error('Directory is not ready');
		const scope = this.directory.identity();
		const rows = new SvelteMap<string, StaffMember>();
		let total = 0;
		do {
			const { result, staff } = await this.directoryPage(rows.size, signal);
			if (this.directory.identity() !== scope)
				throw new DOMException('Scope changed', 'AbortError');
			total = result.total;
			const previous = rows.size;
			for (const row of staff)
				rows.set(row.id, row);
			if (previous === rows.size && previous < total)
				throw new Error('Directory pagination made no progress');
		} while (rows.size < total);
		return Array.from(rows.values());
	}

	private async readPage(offset: number, signal: AbortSignal) {
		const identity = this.directory.identity();
		const { result, staff } = await this.directoryPage(offset, signal);
		if (identity !== this.directory.identity())
			return;
		signal.throwIfAborted();
		if (!offset) {
			this.seedPage(staff, result.total, result.assignments, result.classSubjects);
		}
		else {
			this.mergeStaff(staff);
			this.mergeClassSubjects(result.classSubjects);
			this.staffAssignments = mergeById(this.staffAssignments, result.assignments);
		}
		const ids = staff.map(row => row.id);
		this.pageIds = offset ? [...new SvelteSet([...this.pageIds, ...ids])] : ids;
		this.totalStaff = this.pageIds.length <= offset ? offset : result.total;
		this.versions.markLoaded();
	}

	get loadedCount() {
		return this.directory.directoryQueries ? this.pageIds.length : this.staff.length;
	}

	private readonly versions = new RouteVersionSnapshot(STAFF_VERSION_FAMILIES);

	readonly filters: ListFiltersState<StaffListFilters>;

	private disposed = false;
	private readonly commands: ReturnType<typeof createStaffService>;
	private permissionIdentity = $state<string>();

	dispose() {
		this.disposed = true;
		this.listRequestVersion++;
		this.permissionLoadVersion++;
		this.controller?.abort();
		this.detailController?.abort();
		this.creationPermissionData.reset();
		this.filters.dispose();
	}

	constructor(private readonly getUrl: () => URL, readonly directory: StaffDirectory) {
		this.commands = createStaffService(directory.commands, this, () => this.disposed ? null : directory.identity());
		this.creationPermissionData = new StaffPermissionFormDataState(directory.form, directory.identity);
		this.filters = new ListFiltersState(
			{
				getUrl,
				write: writeStaffListFilters,
				goto: directory.navigate,
				manualDisposal: true,
			},
			() => readStaffListFilters(getUrl()),
		);
	}

	get classes() {
		return this.directory.classes;
	}

	get selectedId() {
		return staffDetailIdFromUrl(this.getUrl());
	}

	get selected() {
		const id = this.selectedId;
		if (!id) {
			return undefined;
		}
		return this.findStaff(id);
	}

	get usesFullRoster() {
		return !this.directory.directoryQueries && staffListUsesFullRoster(this.committed ?? this.filters.values);
	}

	private rosterMember(id: string) {
		return this.staff.find(member => member.id === id)
			?? this.fullRosterStaff.find(member => member.id === id);
	}

	findStaff(id: string): StaffMember | undefined {
		const drawer = this.drawerMember;
		return this.rosterMember(id)
			?? (drawer?.scope === this.directory.identity() && drawer.member.id === id && this.selectedId === id
				? drawer.member
				: undefined);
	}

	filterVisible(members: readonly StaffMember[]): StaffMember[] {
		if (this.directory.directoryQueries) {
			const rows = new SvelteMap(members.map(row => [row.id, row]));
			return this.pageIds.flatMap(id => rows.get(id) ?? []);
		}
		const classNameById = new SvelteMap(this.classes.map(classGroup => [classGroup.id, classGroup.name]));
		return filterStaffList(members, this.committed ?? this.filters.values, { classNameById });
	}

	get visibleStaff() {
		return this.filterVisible(this.listSourceStaff());
	}

	private listSourceStaff(): readonly StaffMember[] {
		if (!this.usesFullRoster) {
			return this.staff;
		}
		if (this.fullRosterStaff.length > 0) {
			return this.fullRosterStaff;
		}
		return this.staff;
	}

	staffAssignmentsForStaff(staffId: string): StaffAssignment[] {
		return this.staffAssignments.filter(row => row.staffId === staffId);
	}

	permissionAssignmentsForStaff(staffId: string): StaffPermissionAssignmentView[] {
		return this.staffPermissionAssignments.filter(row => row.staffId === staffId);
	}

	customPermissionAssignmentsForStaff(staffId: string): StaffPermissionAssignmentView[] {
		return customAssignmentsForStaff(this.permissionAssignmentsForStaff(staffId));
	}

	permissionProfileBindingsForStaff(staffId: string): StaffPermissionProfileBinding[] {
		return bindingsForStaff(
			this.staffPermissionProfileBindings,
			staffId,
			this.staffScope().academicYearId,
		);
	}

	findPermissionProfile(id: string): StaffPermissionProfile | undefined {
		return this.staffPermissionProfiles.find(profile => profile.id === id);
	}

	hasStaffPermissionData(key: string) {
		return this.staffPermissionDataKey === key && this.permissionIdentity === this.directory.identity();
	}

	seedPage(
		staff: StaffMember[],
		totalStaff: number,
		assignments: StaffAssignment[] = [],
		classSubjects: ClassSubject[] = [],
	) {
		this.staff = staff;
		this.totalStaff = totalStaff;
		this.mergeStaffAssignments(assignments);
		this.mergeClassSubjects(classSubjects);
		this.versions.markLoaded();
	}

	mergeStaff(incoming: readonly StaffMember[]) {
		const byId = Object.fromEntries(this.staff.map(member => [member.id, member])) as Record<string, StaffMember>;
		for (const member of incoming) {
			byId[member.id] = member;
		}
		this.staff = Object.values(byId);
	}

	mergeStaffAssignments(rows: readonly StaffAssignment[]) {
		this.staffAssignments = mergeById(this.staffAssignments, rows);
	}

	mergeClassSubjects(rows: readonly ClassSubject[]) {
		this.classSubjects = mergeById(this.classSubjects, rows);
	}

	seedStaffPermissionData(
		data: {
			assignments: StaffPermissionAssignmentView[];
			catalog: PermissionCatalogEntry[];
			profiles: StaffPermissionProfile[];
			bindings: StaffPermissionProfileBinding[];
			bindingScopeLabels: Record<string, string>;
		},
		key: string,
	) {
		this.staffPermissionAssignments = data.assignments;
		this.permissionCatalog = data.catalog;
		this.staffPermissionProfiles = data.profiles;
		this.staffPermissionProfileBindings = data.bindings;
		this.bindingScopeLabels = data.bindingScopeLabels;
		this.permissionIdentity = this.directory.identity();
		this.staffPermissionDataKey = key;
	}

	upsertPermissionAssignment(row: StaffPermissionAssignmentView) {
		this.staffPermissionAssignments = mergeById(this.staffPermissionAssignments, [row]);
	}

	removePermissionAssignment(id: string) {
		this.staffPermissionAssignments = this.staffPermissionAssignments.filter(row => row.id !== id);
	}

	patchStaff(id: string, patch: Partial<StaffMember>) {
		const apply = (list: StaffMember[]) => {
			const index = list.findIndex(member => member.id === id);
			if (index >= 0) {
				list[index] = { ...list[index], ...patch };
			}
		};
		apply(this.staff);
		apply(this.fullRosterStaff);
		if (this.drawerMember?.member.id === id)
			Object.assign(this.drawerMember.member, patch);
	}

	appendStaff(member: StaffMember) {
		if (this.directory.directoryQueries && !this.pageIds.includes(member.id))
			this.pageIds.push(member.id);
		this.mergeStaff([member]);
		this.totalStaff += 1;
	}

	removeStaff(id: string) {
		if (this.selectedId === id)
			this.detailController?.abort();
		if (this.drawerMember?.member.id === id)
			this.drawerMember = undefined;
		this.pageIds = this.pageIds.filter(key => key !== id);
		this.staff = this.staff.filter(member => member.id !== id);
		this.fullRosterStaff = this.fullRosterStaff.filter(member => member.id !== id);
		this.totalStaff = Math.max(0, this.totalStaff - 1);
	}

	staffScope() {
		return this.directory.scope();
	}

	async ensureSelectedStaff(id: string): Promise<boolean> {
		this.detailController?.abort();
		const scope = this.directory.identity();
		const controller = new AbortController();
		this.detailController = controller;
		try {
			const member = this.rosterMember(id)
				?? await this.directory.detail(id, this.staffScope().schoolId, controller.signal);
			if (controller.signal.aborted || scope !== this.directory.identity() || this.selectedId !== id)
				return false;
			this.drawerMember = member ? { scope, member } : undefined;
			return Boolean(member);
		}
		catch (error) {
			if (!controller.signal.aborted && scope === this.directory.identity() && this.selectedId === id)
				this.drawerMember = undefined;
			throw error;
		}
	}

	async loadPermissionData(force = false) {
		const scope = this.staffScope();
		if (!scope.schoolId || !scope.academicYearId) {
			return;
		}
		const key = `${scope.schoolId}:${scope.academicYearId}`;
		if (!force && this.hasStaffPermissionData(key)) {
			return;
		}
		const version = ++this.permissionLoadVersion;
		const identity = this.directory.identity();
		const data = await this.directory.permissions(scope);
		if (version !== this.permissionLoadVersion || identity !== this.directory.identity() || this.disposed)
			return;
		this.staffPermissionScopeDefaults = data.defaults;
		this.defaultScopeLabels = data.defaultScopeLabels;
		this.seedStaffPermissionData({
			assignments: data.assignments,
			catalog: data.catalog,
			profiles: data.profiles,
			bindings: data.bindings,
			bindingScopeLabels: summarizeBindings(data),
		}, key);
	}

	async reloadPermissionData() {
		await this.loadPermissionData(true);
	}

	async refreshList() {
		await this.loadFirstPage();
	}

	clearFullRoster() {
		this.fullRosterStaff = [];
		this.loadingFullRoster = false;
	}

	async loadFirstPage(parent?: AbortSignal) {
		this.controller?.abort();
		this.controller = new AbortController();
		const signal = parent ? AbortSignal.any([this.controller.signal, parent]) : this.controller.signal;
		this.listLoadingMore = false;
		this.loadingFullRoster = false;
		if (this.usesFullRoster)
			return this.loadFullRoster(signal);
		const version = ++this.listRequestVersion;
		this.listLoading = true;
		this.fullRosterStaff = [];
		try {
			if (this.directory.directoryQueries)
				return await this.readPage(0, signal);
			const identity = this.directory.identity();
			const result = await this.directory.legacyPage(
				signal,
				this.staffScope(),
				{ offset: 0, limit: SCHOOL_STAFF_PAGE_SIZE },
			);
			if (signal?.aborted || version !== this.listRequestVersion || identity !== this.directory.identity()) {
				return;
			}
			this.seedPage(result.staff, result.totalStaff, [], result.classSubjects);
		}
		finally {
			if (version === this.listRequestVersion) {
				this.listLoading = false;
			}
		}
	}

	async loadMore() {
		if (this.listLoading || this.listLoadingMore || this.usesFullRoster) {
			return;
		}
		if (this.loadedCount >= this.totalStaff) {
			return;
		}

		const version = this.listRequestVersion;
		this.listLoadingMore = true;
		const signal = this.controller?.signal;
		try {
			if (this.directory.directoryQueries && signal)
				return await this.readPage(this.loadedCount, signal);
			const identity = this.directory.identity();
			const result = await this.directory.legacyPage(
				signal,
				this.staffScope(),
				{ offset: this.staff.length, limit: SCHOOL_STAFF_PAGE_SIZE },
			);
			if (signal?.aborted || version !== this.listRequestVersion || identity !== this.directory.identity()) {
				return;
			}
			this.mergeStaff(result.staff);
			this.mergeClassSubjects(result.classSubjects);
			this.totalStaff = result.totalStaff;
			this.versions.markLoaded();
		}
		finally {
			if (version === this.listRequestVersion) {
				this.listLoadingMore = false;
			}
		}
	}

	async loadFullRoster(signal?: AbortSignal) {
		const version = ++this.listRequestVersion;
		this.listLoading = true;
		this.loadingFullRoster = true;
		try {
			let offset = 0;
			let total = 0;
			let members: StaffMember[] = [];
			let classSubjects: ClassSubject[] = [];

			while (true) {
				const identity = this.directory.identity();
				const result = await this.directory.legacyPage(
					signal,
					this.staffScope(),
					{ offset, limit: SCHOOL_STAFF_PAGE_SIZE },
				);
				if (signal?.aborted || version !== this.listRequestVersion || identity !== this.directory.identity()) {
					return;
				}
				total = result.totalStaff;
				const previous = members.length;
				members = mergeById(members, result.staff);
				if (members.length === previous && previous < total)
					throw new Error('Directory pagination made no progress');
				classSubjects = mergeById(classSubjects, result.classSubjects);
				if (members.length >= total) {
					break;
				}
				offset += SCHOOL_STAFF_PAGE_SIZE;
			}

			this.fullRosterStaff = members;
			this.seedPage(members, total, [], classSubjects);
		}
		finally {
			if (version === this.listRequestVersion) {
				this.listLoading = false;
				this.loadingFullRoster = false;
			}
		}
	}

	async invalidateIfStale() {
		if (!this.versions.hasLoaded() || !this.versions.isStale()) {
			return;
		}
		try {
			await this.refreshList();
			this.staffPermissionDataKey = null;
			const id = this.selectedId;
			if (id) {
				if (!this.selectedResolving && !await this.ensureDrawerSelection(id))
					return;
				await this.reloadPermissionData();
			}
		}
		catch (error) {
			// A newer navigation can supersede this background refresh.
			if (!isPageQueryAbortError(error))
				throw error;
		}
	}

	hydrateFiltersFromUrl() {
		this.committed = readStaffListFilters(this.getUrl());
		this.filters.restore(this.committed);
	}

	queryListPage() {
		return querySchoolStaffPage(this);
	}

	ensureDrawerSelection(staffId: string) {
		return ensureStaffDrawerSelection(this, staffId);
	}

	previewProfileAssignment(input: components['schemas']['ApplyStaffPermissionProfileCommand']) {
		return this.commands.previewProfileAssignment(input);
	}

	previewDefaultScopes(input: components['schemas']['ConfigureStaffPermissionScopeDefaultsCommand']) {
		return this.commands.previewDefaultScopes(input);
	}

	saveDefaultScopes(input: components['schemas']['ConfigureStaffPermissionScopeDefaultsCommand'], successMessage: string) {
		return this.commands.saveDefaultScopes(input, successMessage);
	}

	createStaff(...args: Parameters<typeof this.commands.createStaffOnPage>) {
		return this.commands.createStaffOnPage(...args);
	}

	updateProfile(...args: Parameters<typeof this.commands.updateStaffProfileOnPage>) {
		return this.commands.updateStaffProfileOnPage(...args);
	}

	updateStatus(...args: Parameters<typeof this.commands.updateStaffStatusOnPage>) {
		return this.commands.updateStaffStatusOnPage(...args);
	}

	deleteStaff(...args: Parameters<typeof this.commands.deleteStaffOnPage>) {
		return this.commands.deleteStaffOnPage(...args);
	}

	updateProfilePhoto(...args: Parameters<typeof this.commands.updateStaffProfilePhotoOnPage>) {
		return this.commands.updateStaffProfilePhotoOnPage(...args);
	}

	savePermission(...args: Parameters<typeof this.commands.saveStaffPermissionOnPage>) {
		return this.commands.saveStaffPermissionOnPage(...args);
	}

	deletePermission(...args: Parameters<typeof this.commands.deleteStaffPermissionOnPage>) {
		return this.commands.deleteStaffPermissionOnPage(...args);
	}

	applyPermissionProfile(...args: Parameters<typeof this.commands.applyStaffPermissionProfileOnPage>) {
		return this.commands.applyStaffPermissionProfileOnPage(...args);
	}

	reorderPermissionProfiles(...args: Parameters<typeof this.commands.reorderStaffPermissionProfilesOnPage>) {
		return this.commands.reorderStaffPermissionProfilesOnPage(...args);
	}

	removePermissionProfile(...args: Parameters<typeof this.commands.removeStaffPermissionProfileOnPage>) {
		return this.commands.removeStaffPermissionProfileOnPage(...args);
	}
}

export function setStaffPageState(state: StaffPageState) {
	setContext(STAFF_PAGE_STATE_KEY, state);
}

export function getStaffPageState() {
	return getContext<StaffPageState>(STAFF_PAGE_STATE_KEY);
}
