import type { PageLoadState } from '$lib/page/load-state';
import type { AttendanceDay } from '$lib/types/school';
import type { SessionAttendanceRow, SessionAttendanceStatus } from '$lib/types/session-detail';
import type { AttendanceDirectory } from './application/directory';
import type { AttendancePageSlice } from './lib/attendance-helpers';
import { TASK_QUERY_KEYS } from '$lib/modal/modal-url';
import { getContext, setContext } from 'svelte';
import { prepareRollCall } from './application/directory';
import {
	attendanceClassIdFromUrl,
	attendanceDayDetailIdFromUrl,
	emptyAttendanceSlice,
} from './lib/attendance-helpers';
import { loadAttendanceSlice, queryAttendanceListPage } from './lib/attendance-queries';
import { canonicalAttendanceTaskHref } from './lib/attendance-task';

const ATTENDANCE_PAGE_STATE_KEY = Symbol('attendance-page-state');

export type { AttendancePageSlice };

export class AttendancePageState {
	performRequestDocumentIssuance = (...args: Parameters<AttendanceDirectory['documentRequest']>) => this.directory.documentRequest(...args);

	slice = $state<AttendancePageSlice | null>(null);

	private readonly versions;
	private rosterRead?: AbortController;
	private refreshRead?: AbortController;
	private creationRead?: AbortController;
	private active = true;

	readonly modals;
	roster = $state<SessionAttendanceRow[]>([]);
	rosterLoading = $state(false);
	rosterError = $state(false);
	rosterStatus = $state<PageLoadState>('loading');
	creationOutcome = $state<'failed' | 'saved' | 'saved-refresh-failed' | 'duplicate' | null>(null);
	existingCreationDay = $state<AttendanceDay | null>(null);
	creating = $state(false);
	private rosterRequest = 0;
	private rosterScope = '';

	constructor(private readonly getUrl: () => URL, readonly directory: AttendanceDirectory) {
		this.versions = directory.versions();
		this.modals = directory.createModals({
			allowed: ['attendance-roll-call'],
			owned: ['attendance-roll-call'],
			allowedTabs: ['create'],
			queryKeys: TASK_QUERY_KEYS,
			getUrl,
		});
	}

	hydrateTask() {
		const href = canonicalAttendanceTaskHref(this.getUrl());
		if (href) {
			this.directory.replaceHref(href);
			return;
		}
		this.modals.hydrate();
	}

	openCreationTask() {
		this.modals.open('attendance-roll-call', { tab: 'create' });
	}

	get timeZone() {
		return this.directory.timeZone(this.classNode?.schoolId);
	}

	get classId() {
		return attendanceClassIdFromUrl(this.getUrl()) ?? '';
	}

	get scope() {
		return `${this.directory.identity()}|${this.classId}`;
	}

	classNodeFor(targetClassId = this.classId) {
		return this.directory.classFor(targetClassId);
	}

	get classNode() {
		return this.classNodeFor(this.classId);
	}

	canCreateFor(targetClassId = this.classId) {
		return this.classNodeFor(targetClassId)?.attendanceMode === 'daily'
			&& this.directory.canRecord(targetClassId);
	}

	get canCreate() {
		return this.canCreateFor(this.classId);
	}

	get today() {
		return this.directory.today(this.timeZone);
	}

	cancelRosterLoad() {
		this.rosterRead?.abort();
		this.creationRead?.abort();
		this.rosterRequest += 1;
		this.rosterScope = '';
		this.roster = [];
		this.rosterLoading = false;
		this.rosterError = false;
		this.rosterStatus = 'loading';
	}

	async loadCreationRoster(targetClassId = this.classId) {
		if (!this.active)
			return;
		this.rosterRead?.abort();
		const controller = this.rosterRead = new AbortController();
		const request = ++this.rosterRequest;
		const scope = `${this.scope}:${targetClassId}`;
		this.roster = [];
		this.rosterScope = '';
		this.rosterError = false;
		if (!this.canCreateFor(targetClassId)) {
			this.rosterLoading = false;
			this.rosterStatus = this.classNodeFor(targetClassId)?.attendanceMode === 'daily' ? 'denied' : 'unavailable';
			return;
		}
		this.rosterStatus = 'loading';
		this.rosterLoading = true;
		try {
			const rows = await this.directory.roster(targetClassId, controller.signal);
			if (request === this.rosterRequest && scope === `${this.scope}:${targetClassId}`) {
				if (!this.canCreateFor(targetClassId)) {
					this.rosterStatus = 'denied';
					return;
				}
				this.roster = rows;
				this.rosterScope = scope;
				this.rosterStatus = rows.length ? 'ready' : 'empty';
			}
		}
		catch (error) {
			if (request === this.rosterRequest && scope === `${this.scope}:${targetClassId}`) {
				this.rosterError = true;
				this.rosterStatus = this.directory.loadError(error);
			}
		}
		finally {
			if (request === this.rosterRequest) {
				this.rosterLoading = false;
			}
		}
	}

	async createRollCall(date: string, marks: Record<string, SessionAttendanceStatus>, targetClassId = this.classId): Promise<AttendanceDay | null> {
		const expectedScope = `${this.scope}:${targetClassId}`;
		if (!this.active || this.creating || !this.canCreateFor(targetClassId) || this.rosterLoading || this.rosterError || this.rosterScope !== expectedScope)
			return null;
		const prepared = prepareRollCall(targetClassId, date, this.today, this.roster, marks, this.directory.translate('attendanceDay.dailyRollCall'));
		if (!prepared)
			return null;
		const { day, marks: attendanceByStudent } = prepared;
		this.creating = true;
		this.creationOutcome = null;
		this.existingCreationDay = null;
		const scope = this.scope;
		const rosterRequest = this.rosterRequest;
		const classId = targetClassId;
		const controller = this.creationRead = new AbortController();
		const current = () => this.active && scope === this.scope && rosterRequest === this.rosterRequest && this.canCreateFor(classId);
		try {
			const existing = await this.directory.duplicate(classId, date, controller.signal);
			if (!current())
				return null;
			if (existing) {
				this.existingCreationDay = existing;
				this.creationOutcome = 'duplicate';
				if (classId === this.classId) {
					try {
						await this.refreshSlice(classId);
					}
					catch { /* The exact duplicate remains available even if the list refresh fails. */ }
				}
				if (current())
					this.directory.error(this.directory.translate('attendanceDay.alreadyExists'));
				return null;
			}
			const previous = this.slice;
			const result = await this.directory.mutate({
				current,
				versionKeys: ['attendance'],
				request: () => this.directory.record({ kind: 'daily', classGroupId: classId, date }, attendanceByStudent, { newCallOnly: true, current }),
				apply: () => {
					if (classId === this.classId) {
						this.slice = { classId, attendanceDays: [day, ...this.daysFor(classId)].sort((a, b) => b.date.localeCompare(a.date)) };
					}
				},
				rollback: () => {
					if (scope === this.scope && classId === this.classId) {
						this.slice = previous;
					}
				},
				onSuccess: async () => {
					if (current()) {
						this.creationOutcome = 'saved';
						if (classId === this.classId) {
							try {
								await this.refreshSlice(classId);
							}
							catch (error) {
								if (current())
									this.creationOutcome = 'saved-refresh-failed';
								throw error;
							}
						}
					}
				},
				successMessage: this.directory.translate('attendanceDay.bulkSuccess'),
			});
			if (result === null && current())
				this.creationOutcome = 'failed';
			return result !== null && current() ? day : null;
		}
		catch {
			if (current()) {
				this.creationOutcome = 'failed';
				this.directory.error(this.directory.translate('attendanceDay.createFailed'));
			}
			return null;
		}
		finally {
			this.creating = false;
		}
	}

	applySlice(classId: string, data: Partial<Omit<AttendancePageSlice, 'classId'>>) {
		this.slice = { ...emptyAttendanceSlice(classId), ...data, classId };
		this.versions.markLoaded();
	}

	seed(classId: string, data: Partial<Omit<AttendancePageSlice, 'classId'>>) {
		this.applySlice(classId, data);
	}

	dispose() {
		this.active = false;
		this.clear();
	}

	clear() {
		this.cancelRosterLoad();
		this.refreshRead?.abort();
		this.slice = null;
	}

	get selectedId() {
		return attendanceDayDetailIdFromUrl(this.getUrl());
	}

	get selected() {
		const classId = attendanceClassIdFromUrl(this.getUrl());
		if (!classId) {
			return undefined;
		}
		return this.selectedDay(classId, this.selectedId);
	}

	daysFor(classId: string): AttendanceDay[] {
		return this.slice?.classId === classId ? this.slice.attendanceDays : [];
	}

	selectedDay(classId: string, dayId?: string) {
		if (!dayId || this.slice?.classId !== classId) {
			return undefined;
		}
		return this.slice.attendanceDays.find(day => day.id === dayId);
	}

	patchAttendanceDay(id: string, patch: Partial<AttendanceDay>) {
		if (!this.slice) {
			return;
		}
		this.slice = {
			...this.slice,
			attendanceDays: this.slice.attendanceDays.map(day =>
				day.id === id ? { ...day, ...patch } : day,
		),
		};
	}

	queryListPage(classId: string) {
		return queryAttendanceListPage(classId, this);
	}

	async refreshSlice(classId: string) {
		const scope = this.scope;
		this.refreshRead?.abort();
		const controller = this.refreshRead = new AbortController();
		const data = await loadAttendanceSlice(this.directory, classId, controller.signal);
		if (this.active && !controller.signal.aborted && scope === this.scope) {
			this.applySlice(classId, data);
		}
	}

	async invalidateIfStale() {
		if (!this.versions.isStale()) {
			return;
		}
		const classId = this.slice?.classId ?? attendanceClassIdFromUrl(this.getUrl());
		if (!classId) {
			return;
		}
		await this.refreshSlice(classId);
	}
}

export function setAttendancePageState(state: AttendancePageState) {
	setContext(ATTENDANCE_PAGE_STATE_KEY, state);
}

export function getAttendancePageState() {
	return getContext<AttendancePageState>(ATTENDANCE_PAGE_STATE_KEY);
}
