import type { SchoolOverviewResponse } from '$lib/api/dashboard-data';
import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { DashboardPort } from './application/dashboard';
import type { DashboardPageSlice } from './lib/dashboard-helpers';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { getContext, setContext } from 'svelte';
import { loadDashboardSlice, queryDashboardListPage } from './lib/dashboard-queries';

const DASHBOARD_VERSION_FAMILIES = [
	'school',
	'students',
	'staff',
	'enrollments',
	'subjectEnrollments',
	'attendance',
	'incidents',
	'schoolYearEvents',
	'billing',
	'fees',
	'payments',
	'evaluations',
	'reportCards',
] as const satisfies readonly EntityVersionKey[];

const DASHBOARD_PAGE_STATE_KEY = Symbol('dashboard-page-state');

export type { DashboardPageSlice };

export class DashboardPageState {
	slice = $state<DashboardPageSlice | null>(null);

	private readonly versions: RouteVersionSnapshot;
	private generation = 0;

	constructor(private readonly ports: DashboardPort, version?: (key: EntityVersionKey) => number) {
		this.versions = new RouteVersionSnapshot(DASHBOARD_VERSION_FAMILIES, version);
	}

	applySlice(data: DashboardPageSlice) {
		this.generation++;
		this.slice = data;
		this.versions.markLoaded();
	}

	clear() {
		this.generation++;
		this.slice = null;
	}

	get overview(): SchoolOverviewResponse | null {
		return this.slice?.overview ?? null;
	}

	queryListPage() {
		return queryDashboardListPage(this, this.ports);
	}

	async refreshSlice() {
		const generation = ++this.generation;
		const scope = this.ports.identity();
		const data = await loadDashboardSlice(this.ports);
		if (generation === this.generation && scope === this.ports.identity())
			this.applySlice(data);
	}

	async invalidateIfStale() {
		if (!this.versions.hasLoaded() || !this.versions.isStale()) {
			return;
		}
		await this.refreshSlice();
	}
}

export function setDashboardPageState(state: DashboardPageState) {
	setContext(DASHBOARD_PAGE_STATE_KEY, state);
}

export function getDashboardPageState() {
	return getContext<DashboardPageState>(DASHBOARD_PAGE_STATE_KEY);
}
