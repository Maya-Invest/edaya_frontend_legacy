import type { LogbookSave, SessionDetail, SessionLogbook, SessionSubjectMatterOption } from '$lib/types/session-detail';
import type { PageQueryRequest } from '../../../lib/timetable-page-status';
import type { TimetablePageState } from '../../../timetable-page.svelte';
import type { LogbookPort } from './application/logbook';
import { getContext, setContext } from 'svelte';
import {
	sessionDetailIdFromUrl,
	timetableClassIdFromUrl,
} from '../../../lib/timetable-helpers';
import { resolveTimetablePageLoad } from '../../../lib/timetable-page-status';
import { teachingLog } from './application/logbook';

const SESSION_LOGBOOK_TAB_KEY = Symbol('session-logbook-tab');

export interface SessionLogbookTabSlice {
	sessionId: string;
	classGroupId: string;
	classSubjectId: string;
	date: string;
	subjectMatters: SessionSubjectMatterOption[];
	logbook?: SessionLogbook;
}

function emptySlice(sessionId: string): SessionLogbookTabSlice {
	return {
		sessionId,
		classGroupId: '',
		classSubjectId: '',
		date: '',
		subjectMatters: [],
	};
}

export class SessionLogbookTabState {
	slice = $state<SessionLogbookTabSlice | null>(null);
	private validateSurface?: (logbookExists: boolean) => void;

	private readonly service;
	private generation = 0;
	private request = 0;
	private scope = $state('');
	private pending?: { scope: string };
	constructor(private readonly getPage: () => Pick<TimetablePageState, 'selectedSession' | 'events' | 'selectedId' | 'classId'>, private readonly port: LogbookPort) {
		this.service = teachingLog(port);
	}

	private identity() {
		const page = this.getPage();
		return JSON.stringify([this.generation, this.port.identity(), page.classId, page.selectedId]);
	}

	configureSurfaceValidation(validate: (logbookExists: boolean) => void) {
		this.validateSurface = validate;
		if (this.slice && this.scope === this.identity()) {
			validate(this.slice.logbook !== undefined);
		}
	}

	clear() {
		this.generation++;
		this.pending = undefined;
		this.scope = '';
		this.slice = null;
	}

	seed(sessionId: string, data: Omit<SessionLogbookTabSlice, 'sessionId'>) {
		this.scope = this.identity();
		if (!this.slice || this.slice.sessionId !== sessionId) {
			this.slice = { ...emptySlice(sessionId), ...data, sessionId };
			this.validateSurface?.(data.logbook !== undefined);
			return;
		}
		this.slice = { ...this.slice, ...data, sessionId };
		this.validateSurface?.(data.logbook !== undefined);
	}

	detailFor(sessionId: string): SessionDetail | undefined {
		const slice = this.scope === this.identity() && this.slice?.sessionId === sessionId ? this.slice : undefined;
		if (!slice) {
			return undefined;
		}
		return {
			sessionId: slice.sessionId,
			classGroupId: slice.classGroupId,
			classSubjectId: slice.classSubjectId,
			date: slice.date,
			attendance: [],
			subjectMatters: slice.subjectMatters,
			logbook: slice.logbook,
		};
	}

	patchLogbook(sessionId: string, logbook: SessionLogbook | undefined) {
		if (this.slice?.sessionId !== sessionId) {
			return;
		}
		this.slice = { ...this.slice, logbook };
	}

	query() {
		return (url: URL, request?: PageQueryRequest) => resolveTimetablePageLoad(url, {
			empty: () => ({}),
			load: async (signal) => {
				const sessionId = sessionDetailIdFromUrl(url);
				const classId = timetableClassIdFromUrl(url);
				if (!sessionId || !classId) {
					return {};
				}

				const page = this.getPage();
				const session = page.selectedSession(classId, sessionId)
					?? page.events.find(event => event.id === sessionId);
				if (!session) {
					return {};
				}

				const scope = this.identity();
				const version = ++this.request;
				const loaded = await this.port.read({ id: session.id, kind: session.kind }, signal);
				signal.throwIfAborted();
				if (scope !== this.identity() || version !== this.request)
					throw new DOMException('Session changed', 'AbortError');
				if (loaded) {
					this.seed(sessionId, {
						classGroupId: loaded.classGroupId,
						classSubjectId: loaded.classSubjectId,
						date: loaded.date,
						subjectMatters: loaded.subjectMatters,
						logbook: loaded.logbook,
					});
				}
				return {};
			},
			hasItems: () => true,
			errorMessage: 'Unable to load session logbook.',
		}, request);
	}

	async loadLogbook(targetId: string) {
		const scope = this.identity();
		const state = await this.service.editor(targetId);
		if (scope !== this.identity() || targetId !== this.getPage().selectedId)
			throw new DOMException('Session changed', 'AbortError');
		return state;
	}

	private async write(action: 'save' | 'validate', request: () => Promise<unknown>) {
		const scope = this.identity();
		if (this.pending?.scope === scope || this.scope !== scope)
			return false;
		const pending = this.pending = { scope };
		const current = () => this.pending === pending && this.identity() === scope;
		try {
			const result = await this.port.mutate({
				current,
				request,
				versionKeys: action === 'save' ? ['planning', 'subjects'] : ['planning'],
				successMessage: this.port.message(action === 'save' ? 'planning.session.logbookSuccess' : 'corrections.validateLogbook'),
			});
			return current() && result !== null;
		}
		finally {
			if (this.pending === pending)
				this.pending = undefined;
		}
	}

	async validateLogbook(sessionIds: string[]) {
		return this.write('validate', () => this.service.validate(sessionIds));
	}

	async saveLogbook(input: LogbookSave) {
		if (!this.detailFor(input.sessionId) || this.getPage().selectedId !== input.sessionId)
			return false;
		return this.write('save', () => this.service.save(input));
	}
}

export function setSessionLogbookTabState(state: SessionLogbookTabState) {
	setContext(SESSION_LOGBOOK_TAB_KEY, state);
}

export function getSessionLogbookTabState() {
	return getContext<SessionLogbookTabState>(SESSION_LOGBOOK_TAB_KEY);
}
