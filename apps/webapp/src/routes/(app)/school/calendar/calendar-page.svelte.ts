import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { SchoolYearEvent } from '$lib/types/school';
import type { CalendarPort } from './application/calendar';
import { academicContext } from '$lib/academic/context.svelte';
import { authSession } from '$lib/auth/session.svelte';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { readCalendarListFilters, writeCalendarListFilters } from '$lib/list/list-url-filters';
import { appGoto } from '$lib/navigation/app-navigation';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { getContext, setContext } from 'svelte';

const CALENDAR_VERSION_FAMILIES = ['schoolYearEvents'] as const satisfies readonly EntityVersionKey[];

const CALENDAR_PAGE_STATE_KEY = Symbol('calendar-page-state');

export class CalendarPageState {
	createCalendarEvent = (...args: Parameters<CalendarPort['createCalendarEventOnPage']> extends [unknown, ...infer Rest] ? Rest : never) => this.ports.createCalendarEventOnPage(this, ...args);

	updateCalendarEvent = (...args: Parameters<CalendarPort['updateCalendarEventOnPage']> extends [unknown, ...infer Rest] ? Rest : never) => this.ports.updateCalendarEventOnPage(this, ...args);

	deleteCalendarEvent = (...args: Parameters<CalendarPort['deleteCalendarEventOnPage']> extends [unknown, ...infer Rest] ? Rest : never) => this.ports.deleteCalendarEventOnPage(this, ...args);

	events = $state<SchoolYearEvent[]>([]);
	readonly filters: ListFiltersState<{ q: string; type: string }>;

	private readonly versions = new RouteVersionSnapshot(CALENDAR_VERSION_FAMILIES);

	constructor(private readonly ports: CalendarPort, private readonly getUrl: () => URL) {
		this.filters = new ListFiltersState(
			{
				getUrl,
				write: writeCalendarListFilters,
				goto: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
			},
			() => readCalendarListFilters(getUrl()),
		);
	}

	seed(events: SchoolYearEvent[]) {
		this.events = events;
		this.versions.markLoaded();
	}

	findEvent(eventId: string): SchoolYearEvent | undefined {
		return this.events.find(event => event.id === eventId);
	}

	appendEvent(event: SchoolYearEvent) {
		this.events = [...this.events.filter(entry => entry.id !== event.id), event];
	}

	removeEvent(eventId: string) {
		this.events = this.events.filter(event => event.id !== eventId);
	}

	patchEvent(eventId: string, patch: Partial<SchoolYearEvent>) {
		this.events = this.events.map(event =>
			event.id === eventId ? { ...event, ...patch } : event,
		);
	}

	queryListPage() {
		return this.ports.querySchoolCalendarPage(this);
	}

	async refreshSlice(signal?: AbortSignal) {
		const schoolId = authSession.schoolId ?? academicContext.schools[0]?.id ?? '';
		const yearId = academicContext.yearId;
		let events: SchoolYearEvent[];
		try {
			events = await this.ports.loadCalendarEvents(yearId, schoolId, signal);
		}
		catch (error) {
			if (!([403, 401].includes(this.ports.status(error) ?? 0))) {
				throw error;
			}
			events = [];
		}
		signal?.throwIfAborted();
		if (yearId === academicContext.yearId && schoolId === (authSession.schoolId ?? academicContext.schools[0]?.id ?? '')) {
			this.seed(events);
		}
	}

	async invalidateIfStale() {
		if (!this.versions.hasLoaded() || !this.versions.isStale()) {
			return;
		}
		await this.refreshSlice();
	}
}

export function setCalendarPageState(state: CalendarPageState) {
	setContext(CALENDAR_PAGE_STATE_KEY, state);
}

export function getCalendarPageState(): CalendarPageState {
	return getContext<CalendarPageState>(CALENDAR_PAGE_STATE_KEY);
}
