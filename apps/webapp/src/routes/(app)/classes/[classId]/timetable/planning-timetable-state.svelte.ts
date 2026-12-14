import type { PlanningSlotFromDates } from '$lib/scheduling/planning-calendar';
import type { PlanningEvent } from '$lib/types/school';
import type { LessonDraft, PlanningActions } from './application/lesson';
import { getContext, setContext } from 'svelte';
import { planLesson } from './application/lesson';

export const PLANNING_TIMETABLE_CONTEXT_KEY = Symbol('planning-timetable');

export interface PlanningTimetableContext {
	onAttendance?: (eventId: string) => void;
}

export class PlanningTimetableState {
	private pending?: { scope: string };
	private disposed = false;
	constructor(private readonly port: PlanningActions) {}
	get performUpdateSchedule() { return this.port.updateSchedule; }
	get performCreateSchedule() { return this.port.createSchedule; }
	get performCreateAssessment() { return this.port.createAssessment; }
	get performReschedulePlanningSlot() { return this.port.reschedulePlanningSlot; }
	get performUpdateSession() { return this.port.updateSession; }
	get loadSubjectsForClass() { return this.port.subjects; }

	async performCreateSession(input: LessonDraft) {
		const scope = this.port.identity();
		if (this.disposed || this.pending?.scope === scope)
			return null;
		const pending = this.pending = { scope };
		try {
			return await planLesson(this.port, input, () => this.pending === pending && scope === this.port.identity());
		}
		finally {
			if (this.pending === pending)
				this.pending = undefined;
		}
	}

	dispose() {
		this.pending = undefined;
		this.disposed = true;
		this.confirmBusy = false;
		this.closeConfirm();
		this.onAttendance = undefined;
	}

	confirmOpen = $state(false);
	confirmBusy = $state(false);
	pendingReschedule = $state<{
		event: PlanningEvent;
		slot: PlanningSlotFromDates;
	} | null>(null);

	private onAttendance?: (eventId: string) => void;

	configure(options: { onAttendance?: (eventId: string) => void }) {
		this.onAttendance = options.onAttendance;
	}

	get context(): PlanningTimetableContext {
		return {
			onAttendance: eventId => this.onAttendance?.(eventId),
		};
	}

	queueReschedule(event: PlanningEvent, slot: PlanningSlotFromDates) {
		this.pendingReschedule = { event, slot };
		this.confirmOpen = true;
	}

	closeConfirm() {
		if (this.confirmBusy) {
			return;
		}
		this.confirmOpen = false;
		this.pendingReschedule = null;
	}

	async confirmReschedule(
		mutate: (input: {
			sessionId: string;
			kind: PlanningEvent['kind'];
			scheduleId?: string;
			day: PlanningSlotFromDates['day'];
			dayOfWeek: PlanningSlotFromDates['dayOfWeek'];
			startTime: string;
			endTime: string;
		}) => Promise<boolean>,
	) {
		if (this.disposed || this.confirmBusy || !this.pendingReschedule) {
			return;
		}

		this.confirmBusy = true;
		const pending = this.pendingReschedule;
		const { event, slot } = pending;
		const scope = this.port.identity();
		try {
			const ok = await mutate({
				sessionId: event.id,
				kind: event.kind,
				scheduleId: event.scheduleId,
				day: slot.day,
				dayOfWeek: slot.dayOfWeek,
				startTime: slot.startTime,
				endTime: slot.endTime,
			});
			if (!ok || pending !== this.pendingReschedule || this.port.identity() !== scope)
				return;
			this.confirmOpen = false;
			this.pendingReschedule = null;
		}
		finally {
			this.confirmBusy = false;
		}
	}
}

export function setPlanningTimetableState(state: PlanningTimetableState) {
	setContext(PLANNING_TIMETABLE_CONTEXT_KEY, state);
}

export function getPlanningTimetableState(): PlanningTimetableState {
	return getContext<PlanningTimetableState>(PLANNING_TIMETABLE_CONTEXT_KEY);
}

export function getPlanningTimetableContext(): PlanningTimetableContext {
	return getPlanningTimetableState().context;
}
