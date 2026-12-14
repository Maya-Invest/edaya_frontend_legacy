import type { components } from '$lib/api/schema';
import type { PlanningEvent } from '$lib/types/school';
import type { TimetablePort } from './application/timetable';
import type { TimetablePageSlice } from './lib';
import { getContext, setContext } from 'svelte';
import {
	emptyTimetableSlice,
	queryTimetableListPage,
	sessionDetailIdFromUrl,
	timetableClassIdFromUrl,
} from './lib';

export type TimetableGenerationOptions = components['schemas']['TimetableGenerationOptions'];
export type { TimetablePageSlice };

const KEY = Symbol('timetable-page-state');

export class TimetablePageState {
	performCancelPlanningEvent = (...[event, options]: Parameters<TimetablePort['cancel']>) => {
		const scope = this.identity();
		const current = () => !this.disposed && this.identity() === scope;
		const previous = this.events.find(entry => entry.id === event.id)?.status;
		return this.port.cancel(event, {
			...options,
			current,
			apply: () => {
				this.patchEvent(event.id, { status: 'cancelled' });
				options?.apply?.();
			},
			rollback: () => {
				if (current() && previous !== undefined)
					this.patchEvent(event.id, { status: previous });
				options?.rollback?.();
			},
		});
	};

	private loaded = $state<TimetablePageSlice | null>(null);
	private scope = $state('');
	private disposed = false;
	private refreshController?: AbortController;
	private pending?: { scope: string; result: Promise<void> };
	private identity() { return JSON.stringify([this.port.identity(), this.classId]); }
	get slice() { return this.scope === this.identity() ? this.loaded : null; }
	dispose() {
		this.disposed = true;
		this.refreshController?.abort();
		this.loaded = null;
	}

	busy = $state(false);
	focusDate = $state('');
	activeRange = $state<{ startDate: string; endDate: string } | null>(null);
	private readonly versions;

	constructor(
		private readonly getUrl: () => URL,
		private readonly getClassId: () => string,
		private readonly port: TimetablePort,
	) {
		this.versions = port.versions();
	}

	members(classId: string, signal: AbortSignal) {
		return this.port.members(classId, signal);
	}

	get classId() {
		return this.getClassId();
	}

	get selectedId() {
		return sessionDetailIdFromUrl(this.getUrl());
	}

	get selected() {
		return this.selectedSession(this.classId, this.selectedId);
	}

	private canLoad(): boolean {
		return Boolean(!this.disposed && this.classId && this.port.ready());
	}

	get academicYearRange() {
		return this.port.yearRange();
	}

	get periodRange() {
		if (this.activeRange) {
			return this.activeRange;
		}
		return this.port.periodRange();
	}

	get events() {
		return this.slice?.classId === this.classId ? this.slice.events : [];
	}

	get schedules() {
		return this.slice?.classId === this.classId ? this.slice.schedules : [];
	}

	get students() {
		return this.slice?.classId === this.classId ? this.slice.students : [];
	}

	get subjects() {
		return this.slice?.classId === this.classId ? this.slice.subjects : [];
	}

	get schoolYearEvents() {
		return this.slice?.classId === this.classId ? this.slice.schoolYearEvents : [];
	}

	applySlice(classId: string, data: Partial<Omit<TimetablePageSlice, 'classId'>>, versions = this.versions.capture()) {
		if (this.disposed || this.classId !== classId)
			return;
		this.scope = this.identity();
		this.loaded = { ...emptyTimetableSlice(classId), ...data, classId };
		this.versions.markLoaded(versions);
	}

	seed(classId: string, data: Partial<Omit<TimetablePageSlice, 'classId'>>) {
		this.applySlice(classId, data);
	}

	selectedSession(classId: string, sessionId?: string) {
		if (!sessionId || this.slice?.classId !== classId) {
			return undefined;
		}
		return this.slice.events.find(event => event.id === sessionId);
	}

	patchEvent(id: string, patch: Partial<PlanningEvent>) {
		if (!this.slice) {
			return;
		}
		this.loaded = {
			...this.slice,
			events: this.slice.events.map(event => event.id === id ? { ...event, ...patch } : event),
		};
	}

	queryListPage(classId: string) {
		return queryTimetableListPage(classId, this.port);
	}

	async invalidateIfStale() {
		if (!this.versions.hasLoaded() || !this.versions.isStale() || !this.canLoad()) {
			return;
		}
		try {
			// Closing a wizard navigates while its foreground refresh is still
			// loading the new selection. Do not cancel the read the drawer awaits.
			if (this.pending?.scope === this.identity()) {
				await this.pending.result;
				if (!this.versions.isStale())
					return;
			}
			await this.refresh({ silent: true });
		}
		catch {
			// PageQuery remains the source of truth on first paint; ignore background invalidation errors.
		}
	}

	async refresh(options?: { silent?: boolean }) {
		if (!this.canLoad()) {
			return;
		}
		const pending = { scope: this.identity(), result: this.read(options) };
		this.pending = pending;
		try {
			await pending.result;
		}
		finally {
			if (this.pending === pending)
				this.pending = undefined;
		}
	}

	private async read(options?: { silent?: boolean }) {
		const versions = this.versions.capture();
		this.refreshController?.abort();
		const controller = this.refreshController = new AbortController();
		const scope = this.identity();
		const classId = this.classId;
		const current = () => !controller.signal.aborted && scope === this.identity();
		try {
			const data = await this.port.load(classId, controller.signal);
			if (!current())
				return;
			const schoolYearEvents = await this.port.calendar(data.schoolYearEvents, controller.signal);
			if (current())
				this.applySlice(classId, { ...data, schoolYearEvents }, versions);
		}
		catch (error) {
			if (current() && !options?.silent)
				throw error;
		}
		finally {
			if (controller === this.refreshController)
				this.refreshController = undefined;
		}
	}
}

export function setTimetablePageState(state: TimetablePageState) {
	setContext(KEY, state);
}

export function getTimetablePageState() {
	return getContext<TimetablePageState>(KEY);
}

export { timetableClassIdFromUrl };
