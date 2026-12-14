import type { ScheduleDayOfWeek } from '$lib/scheduling/planning-calendar';
import type { PlanningEvent } from '$lib/types/school';
import type { MutationOptions } from './execute-mutation';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { t } from '$lib/i18n';
import {
	sessionInstantsForSlot,
} from '$lib/scheduling/planning-calendar';
import { toast } from '$lib/toast.svelte';
import { get } from 'svelte/store';

function sessionInstantsForExistingWeek(
	referenceStartsAt: string,
	day: PlanningEvent['day'],
	start: string,
	end: string,
): { startsAt: string; endsAt: string } {
	const instants = sessionInstantsForSlot(referenceStartsAt, {
		day,
		startTime: start,
		endTime: end,
	});
	return {
		startsAt: instants.startsAt.toISOString(),
		endsAt: instants.endsAt.toISOString(),
	};
}

export async function updateSessionMutation(input: {
	sessionId: string;
	title: string;
	classSubjectId?: string | null;
	day: PlanningEvent['day'];
	start: string;
	end: string;
	successMessage?: string;
}): Promise<boolean> {
	const client = getBrowserSchoolClient();

	let existing;
	try {
		existing = await client.entities.lessonSessions.get(input.sessionId);
	}
	catch {
		toast.error(get(t)('dataState.errorDescription'));
		return false;
	}

	const { startsAt, endsAt } = sessionInstantsForExistingWeek(
		String(existing.startsAt),
		input.day,
		input.start,
		input.end,
	);

	const result = await runMutation(async () => {
		await client.commands.rescheduleOccurrence({
			lessonSessionId: input.sessionId,
			startsAt,
			endsAt,
		});
		await client.commands.updateLessonSession({
			lessonSessionId: input.sessionId,
			displayLabel: input.title.trim(),
			...(input.classSubjectId ? { classSubjectId: input.classSubjectId } : {}),
		});
	}, {
		successMessage: input.successMessage,
		versionKeys: ['planning'],
	});
	return result !== null;
}

export async function reschedulePlanningSlotMutation(input: {
	sessionId: string;
	kind: PlanningEvent['kind'];
	scheduleId?: string;
	day: PlanningEvent['day'];
	dayOfWeek: ScheduleDayOfWeek;
	startTime: string;
	endTime: string;
	successMessage?: string;
	errorMessage?: string;
}): Promise<boolean> {
	const client = getBrowserSchoolClient();

	let sessionStartsAt: string;
	try {
		const session = await client.entities.lessonSessions.get(input.sessionId);
		sessionStartsAt = String(session.startsAt);
	}
	catch {
		toast.error(get(t)('dataState.errorDescription'));
		return false;
	}

	const instants = sessionInstantsForSlot(sessionStartsAt, {
		day: input.day,
		startTime: input.startTime,
		endTime: input.endTime,
	});

	const result = await runMutation(async () => {
		if (input.scheduleId) {
			const schedule = await client.entities.schedules.get(input.scheduleId);
			if (!schedule.isRecurring) {
				await client.commands.saveSchedule({
					schedule: {
						...schedule,
						startTime: input.startTime,
						endTime: input.endTime,
						specificDate: instants.startsAt.toISOString().slice(0, 10),
					},
					materialize: false,
				});
			}
		}

		await client.commands.rescheduleOccurrence({
			lessonSessionId: input.sessionId,
			startsAt: instants.startsAt.toISOString(),
			endsAt: instants.endsAt.toISOString(),
		});
	}, {
		successMessage: input.successMessage,
		errorMessage: input.errorMessage,
		versionKeys: ['planning'],
	});

	return result !== null;
}

export async function cancelPlanningEventMutation(
	event: Pick<PlanningEvent, 'id' | 'kind' | 'title'>,
	opts?: Pick<MutationOptions<void>, 'current' | 'successMessage' | 'apply' | 'rollback' | 'onSuccess'>,
): Promise<boolean> {
	if (event.kind !== 'lesson') {
		return false;
	}

	const client = getBrowserSchoolClient();
	const result = await runMutation(async () => {
		await client.commands.cancelLessonSession({ lessonSessionId: event.id });
	}, {
		...opts,
		versionKeys: ['planning'],
	});
	return result !== null;
}
