import type { AcademicCalendarFields, AcademicPeriodFields, calendarService } from './application/calendar';
import type { AcademicPageSlice } from './lib/academic-helpers';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { readAcademicAdminListFilters, writeAcademicAdminListFilters } from '$lib/list/list-url-filters';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { getContext, setContext } from 'svelte';
import {
	readExpandedAcademicYear,
	writeExpandedAcademicYear,
} from './lib/academic-expanded-year';
import { queryAcademicListPage } from './lib/academic-queries';

const ACADEMIC_VERSION_FAMILIES = ['school'] as const;

const ACADEMIC_PAGE_STATE_KEY = Symbol('academic-page-state');

export type { AcademicPageSlice };

export interface CalendarDependencies {
	year: () => string | null;
	years: () => string[];
	replace: (href: string) => void;
	load: () => Promise<AcademicPageSlice>;
	calendar: ReturnType<typeof calendarService>;
}

export class AcademicPageState {
	slice = $state<AcademicPageSlice | null>(null);
	refreshFailed = $state(false);
	refreshBusy = $state(false);
	expandedYear = $state<string | null>(null);
	private generation = 0;

	readonly filters: ListFiltersState<{ q: string; status: string }>;

	private readonly versions = new RouteVersionSnapshot(ACADEMIC_VERSION_FAMILIES);

	constructor(private readonly getUrl: () => URL, private readonly dependencies: CalendarDependencies) {
		this.expandedYear = dependencies.year();
		this.filters = new ListFiltersState(
			{
				getUrl,
				manualDisposal: true,
				write: writeAcademicAdminListFilters,
				goto: dependencies.replace,
			},
			() => readAcademicAdminListFilters(getUrl()),
		);
	}

	applySlice(data: AcademicPageSlice) {
		this.slice = data;
		this.hydrateExpandedYear();
		this.versions.markLoaded();
	}

	hydrateExpandedYear() {
		const url = this.getUrl();
		const allowedYearIds = this.dependencies.years();
		const expandedYear = readExpandedAcademicYear(
			url,
			allowedYearIds,
			this.dependencies.year(),
		);
		this.expandedYear = expandedYear;
		const canonicalHref = writeExpandedAcademicYear(url, expandedYear);
		if (canonicalHref !== `${url.pathname}${url.search}`) {
			void this.dependencies.replace(canonicalHref);
		}
	}

	setExpandedYear(yearId: string | null) {
		this.expandedYear = yearId;
		const url = this.getUrl();
		const href = writeExpandedAcademicYear(url, yearId);
		if (href === `${url.pathname}${url.search}`) {
			return;
		}
		void this.dependencies.replace(href);
	}

	load() {
		return this.dependencies.load();
	}

	dispose() {
		this.filters.dispose();
		this.clear();
	}

	clear() {
		this.generation++;
		this.refreshBusy = false;
		this.refreshFailed = false;
		this.slice = null;
	}

	queryListPage() {
		return queryAcademicListPage(this);
	}

	async refreshSlice() {
		const generation = this.generation;
		const data = await this.load();
		if (generation === this.generation)
			this.applySlice(data);
	}

	async invalidateIfStale() {
		if (!this.versions.isStale()) {
			return;
		}
		await this.refreshSlice();
	}

	private mutationOptions(successMessage?: string) {
		const generation = this.generation;
		return {
			successMessage,
			onRefreshed: async () => {
				if (generation !== this.generation)
					return;
				await this.refreshSlice();
				if (generation === this.generation)
					this.refreshFailed = false;
			},
			onRefreshFailed: () => {
				if (generation === this.generation)
					this.refreshFailed = true;
			},
		};
	}

	async retryRefresh() {
		if (this.refreshBusy) {
			return;
		}
		const generation = this.generation;
		this.refreshBusy = true;
		try {
			await this.dependencies.calendar.refresh();
			if (generation === this.generation)
				await this.refreshSlice();
			if (generation === this.generation)
				this.refreshFailed = false;
		}
		catch {
			if (generation === this.generation)
				this.refreshFailed = true;
		}
		finally {
			if (generation === this.generation)
				this.refreshBusy = false;
		}
	}

	async createYear(input: {
		name?: string;
		shortName?: string;
		startDate: string;
		endDate: string;
		successMessage?: string;
	}): Promise<string | null> {
		const generation = this.generation;
		const yearId = await this.dependencies.calendar.createYear(input.startDate, input.endDate, { ...this.mutationOptions(input.successMessage), name: input.name, shortName: input.shortName });
		if (!yearId || generation !== this.generation) {
			return null;
		}
		this.setExpandedYear(yearId);
		return yearId;
	}

	updateYear(id: string, fields: AcademicCalendarFields, successMessage: string) {
		return this.dependencies.calendar.updateYear(id, fields, this.mutationOptions(successMessage));
	}

	savePeriod(id: string, fields: AcademicPeriodFields, create: boolean, successMessage: string) {
		const mutation = create ? this.dependencies.calendar.createPeriod : this.dependencies.calendar.updatePeriod;
		return mutation(id, fields, this.mutationOptions(successMessage));
	}

	deleteRecord(id: string, year: boolean, successMessage: string) {
		const mutation = year ? this.dependencies.calendar.deleteYear : this.dependencies.calendar.deletePeriod;
		return mutation(id, this.mutationOptions(successMessage));
	}

	async publishYear(yearId: string): Promise<boolean> {
		return this.dependencies.calendar.publishYear(yearId, this.mutationOptions());
	}

	async archiveYear(yearId: string): Promise<boolean> {
		return this.dependencies.calendar.archiveYear(yearId, this.mutationOptions());
	}

	async publishPeriod(periodId: string): Promise<boolean> {
		return this.dependencies.calendar.publishPeriod(periodId, this.mutationOptions());
	}
}

export function setAcademicPageState(state: AcademicPageState) {
	setContext(ACADEMIC_PAGE_STATE_KEY, state);
}

export function getAcademicPageState() {
	return getContext<AcademicPageState>(ACADEMIC_PAGE_STATE_KEY);
}
