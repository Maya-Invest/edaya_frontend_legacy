import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { GuardianListFilters } from '$lib/list/list-url-filters';
import type { Guardian, Student } from '$lib/types/school';
import type { GuardianDirectory } from './application/directory';
import { DEFAULT_LIST_PAGE_SIZE } from '$lib/api/entity-list-filters';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { readGuardianListFilters, writeGuardianListFilters } from '$lib/list/list-url-filters';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { getContext, setContext } from 'svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { createGuardianService } from './application/guardians';
import {
	filterGuardianList,
	guardianListUsesFullRoster,
} from './lib/guardian-list-filters';
import {
	guardianDetailIdFromUrl,
	linkedStudentsForGuardian,
} from './lib/guardian-selectors';
import { ensureGuardianDrawerSelection, querySchoolGuardiansPage } from './lib/guardians-queries';

export const SCHOOL_GUARDIANS_PAGE_SIZE = DEFAULT_LIST_PAGE_SIZE;

const GUARDIANS_VERSION_FAMILIES = ['guardians', 'students'] as const satisfies readonly EntityVersionKey[];

const GUARDIANS_PAGE_STATE_KEY = Symbol('guardians-page-state');

export class GuardiansPageState {
	guardians = $state<Guardian[]>([]);
	students = $state<Student[]>([]);
	fullRosterGuardians = $state<Guardian[]>([]);
	totalGuardians = $state(0);
	listLoading = $state(false);
	listLoadingMore = $state(false);
	loadingFullRoster = $state(false);
	selectedResolving = $state(false);

	private listRequestVersion = 0;
	private controller?: AbortController;
	private detailController?: AbortController;
	private pageIds = $state<string[]>([]);
	private committed = $state<GuardianListFilters>();

	private async directoryPage(offset: number, signal: AbortSignal) {
		const filters = this.committed ?? readGuardianListFilters(this.getUrl());
		return this.directory.page({
			q: filters.q.trim() || undefined,
			sort: (['roster', 'name', 'relation', 'phone', 'students'] as const).find(column => column === filters.sort),
			sortDir: filters.sortDir === 'desc' ? 'desc' : 'asc',
			offset,
			limit: SCHOOL_GUARDIANS_PAGE_SIZE,
		}, signal);
	}

	async exportMatches() {
		const signal = this.controller?.signal;
		if (!signal)
			throw new Error('Directory is not ready');
		const scope = this.directory.scope();
		const rows = new SvelteMap<string, Guardian>();
		let total = 0;
		do {
			const { total: count, guardians, students } = await this.directoryPage(rows.size, signal);
			if (this.directory.scope() !== scope)
				throw new DOMException('Scope changed', 'AbortError');
			this.mergeStudents(students);
			total = count;
			const previous = rows.size;
			for (const row of guardians)
				rows.set(row.id, row);
			if (previous === rows.size && previous < total)
				throw new Error('Directory pagination made no progress');
		} while (rows.size < total);
		return Array.from(rows.values());
	}

	private async readPage(offset: number, signal: AbortSignal) {
		const scope = this.directory.scope();
		const { total, guardians, students } = await this.directoryPage(offset, signal);
		if (scope !== this.directory.scope())
			return;
		signal.throwIfAborted();
		if (!offset) {
			this.seedPage(guardians, students, total);
		}
		else {
			this.mergeGuardians(guardians);
			this.mergeStudents(students);
		}
		const ids = guardians.map(row => row.id);
		this.pageIds = offset ? [...new SvelteSet([...this.pageIds, ...ids])] : ids;
		this.totalGuardians = this.pageIds.length <= offset ? offset : total;
		this.versions.markLoaded();
	}

	get loadedCount() {
		return this.directory.directoryQueries ? this.pageIds.length : this.guardians.length;
	}

	private readonly versions = new RouteVersionSnapshot(GUARDIANS_VERSION_FAMILIES);

	readonly filters: ListFiltersState<GuardianListFilters>;

	private disposed = false;
	private readonly commands: ReturnType<typeof createGuardianService>;

	dispose() {
		this.filters.dispose();
		this.disposed = true;
		this.listRequestVersion++;
		this.controller?.abort();
		this.detailController?.abort();
	}

	constructor(private readonly getUrl: () => URL, private readonly directory: GuardianDirectory) {
		this.commands = createGuardianService(directory.commands, this, () => this.disposed ? null : directory.scope());
		this.filters = new ListFiltersState(
			{
				getUrl,
				write: writeGuardianListFilters,
				goto: directory.navigate,
				manualDisposal: true,
			},
			() => readGuardianListFilters(getUrl()),
		);
	}

	get selectedId() {
		return guardianDetailIdFromUrl(this.getUrl());
	}

	get selected() {
		const id = this.selectedId;
		if (!id) {
			return undefined;
		}
		return this.findGuardian(id);
	}

	findGuardian(id: string): Guardian | undefined {
		return this.guardians.find(guardian => guardian.id === id);
	}

	findStudent(id: string): Student | undefined {
		return this.students.find(student => student.id === id);
	}

	linkedStudents(guardian: Guardian): Student[] {
		return linkedStudentsForGuardian(this.students, guardian);
	}

	get usesFullRoster() {
		return !this.directory.directoryQueries && guardianListUsesFullRoster(this.committed ?? this.filters.values);
	}

	filterVisible(guardians: readonly Guardian[]): Guardian[] {
		if (this.directory.directoryQueries) {
			const rows = new SvelteMap(guardians.map(row => [row.id, row]));
			return this.pageIds.flatMap(id => rows.get(id) ?? []);
		}
		return filterGuardianList(guardians, this.committed ?? this.filters.values, { students: this.students });
	}

	get visibleGuardians() {
		return this.filterVisible(this.listSourceGuardians());
	}

	private listSourceGuardians(): readonly Guardian[] {
		if (!this.usesFullRoster) {
			return this.guardians;
		}
		if (this.fullRosterGuardians.length > 0) {
			return this.fullRosterGuardians;
		}
		return this.guardians;
	}

	seedPage(guardians: Guardian[], students: Student[], totalGuardians: number) {
		this.guardians = guardians;
		this.students = students;
		this.totalGuardians = totalGuardians;
		this.versions.markLoaded();
	}

	mergeGuardians(incoming: readonly Guardian[]) {
		const byId = Object.fromEntries(this.guardians.map(guardian => [guardian.id, guardian])) as Record<string, Guardian>;
		for (const guardian of incoming) {
			byId[guardian.id] = guardian;
		}
		this.guardians = Object.values(byId);
	}

	mergeStudents(incoming: readonly Student[]) {
		const byId = Object.fromEntries(this.students.map(student => [student.id, student])) as Record<string, Student>;
		for (const student of incoming) {
			byId[student.id] = student;
		}
		this.students = Object.values(byId);
	}

	patchGuardian(id: string, patch: Partial<Guardian>) {
		const index = this.guardians.findIndex(guardian => guardian.id === id);
		if (index >= 0) {
			this.guardians[index] = { ...this.guardians[index], ...patch };
		}
	}

	appendGuardian(guardian: Guardian) {
		if (this.directory.directoryQueries && !this.pageIds.includes(guardian.id))
			this.pageIds.push(guardian.id);
		this.mergeGuardians([guardian]);
		this.totalGuardians += 1;
	}

	removeGuardian(id: string) {
		this.pageIds = this.pageIds.filter(key => key !== id);
		this.guardians = this.guardians.filter(guardian => guardian.id !== id);
		this.totalGuardians = Math.max(0, this.totalGuardians - 1);
	}

	async ensureSelectedGuardian(id: string): Promise<boolean> {
		this.detailController?.abort();
		if (this.findGuardian(id)) {
			return true;
		}
		const scope = this.directory.scope();
		const controller = new AbortController();
		this.detailController = controller;
		const guardian = await this.directory.detail(id, controller.signal);
		if (controller.signal.aborted || scope !== this.directory.scope() || this.selectedId !== id)
			return false;
		if (!guardian) {
			return false;
		}
		this.mergeGuardians([guardian]);
		return true;
	}

	async refreshList() {
		await this.loadFirstPage();
	}

	clearFullRoster() {
		this.fullRosterGuardians = [];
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
		this.fullRosterGuardians = [];
		try {
			if (this.directory.directoryQueries)
				return await this.readPage(0, signal);
			const scope = this.directory.scope();
			const schoolId = this.directory.schoolId();
			if (!schoolId) {
				return;
			}
			const result = await this.directory.legacyPage(signal, {
				schoolId,
				offset: 0,
				limit: SCHOOL_GUARDIANS_PAGE_SIZE,
			});
			if (signal?.aborted || version !== this.listRequestVersion || scope !== this.directory.scope()) {
				return;
			}
			this.seedPage(result.guardians, result.students, result.totalGuardians);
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
		if (this.loadedCount >= this.totalGuardians) {
			return;
		}

		const version = this.listRequestVersion;
		this.listLoadingMore = true;
		const signal = this.controller?.signal;
		try {
			if (this.directory.directoryQueries && signal)
				return await this.readPage(this.loadedCount, signal);
			const scope = this.directory.scope();
			const schoolId = this.directory.schoolId();
			if (!schoolId) {
				return;
			}
			const result = await this.directory.legacyPage(signal, {
				schoolId,
				offset: this.guardians.length,
				limit: SCHOOL_GUARDIANS_PAGE_SIZE,
			});
			if (signal?.aborted || version !== this.listRequestVersion || scope !== this.directory.scope()) {
				return;
			}
			this.mergeGuardians(result.guardians);
			this.mergeStudents(result.students);
			this.totalGuardians = result.totalGuardians;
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
			const scope = this.directory.scope();
			const schoolId = this.directory.schoolId();
			if (!schoolId) {
				return;
			}
			const result = await this.directory.roster(schoolId, signal);
			if (signal?.aborted || version !== this.listRequestVersion || scope !== this.directory.scope()) {
				return;
			}
			this.fullRosterGuardians = result.guardians;
			this.mergeStudents(result.students);
			this.seedPage(result.guardians, result.students, result.guardians.length);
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
		await this.refreshList();
	}

	hydrateFiltersFromUrl() {
		this.committed = readGuardianListFilters(this.getUrl());
		this.filters.restore(this.committed);
	}

	queryListPage() {
		return querySchoolGuardiansPage(this);
	}

	ensureDrawerSelection(guardianId: string) {
		return ensureGuardianDrawerSelection(this, guardianId);
	}

	createGuardian(...args: Parameters<typeof this.commands.create>) {
		return this.commands.create(...args);
	}

	updateContact(...args: Parameters<typeof this.commands.update>) {
		return this.commands.update(...args);
	}

	deleteGuardian(...args: Parameters<typeof this.commands.remove>) {
		return this.commands.remove(...args);
	}

	updateProfilePhoto(...args: Parameters<typeof this.commands.photo>) {
		return this.commands.photo(...args);
	}
}

export function setGuardiansPageState(state: GuardiansPageState) {
	setContext(GUARDIANS_PAGE_STATE_KEY, state);
}

export function getGuardiansPageState() {
	return getContext<GuardiansPageState>(GUARDIANS_PAGE_STATE_KEY);
}
