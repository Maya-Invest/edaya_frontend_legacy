import type { components } from '$lib/api/schema';
import type { ScheduleDayOfWeek } from '$lib/scheduling/planning-calendar';
import type { Evaluation, PlanningEvent, Subject, TimetableSchedule } from '$lib/types/school';
import type { TimetableRouteMutationOptions } from '../lib/timetable-route-mutation';
import { mondayOfWeekUtc, TIMETABLE_DAY_OFFSET } from '$lib/scheduling/planning-calendar';

type Schema = components['schemas'];
type Lesson = Pick<Schema['LessonSession'], 'id' | 'scheduleId'>;
export interface LessonPort {
	identity: () => string;
	school: () => string | undefined | null;
	now: () => number;
	notifyError: (message: string) => void;
	message: (key: string) => string;
	mutate: <T>(options: TimetableRouteMutationOptions<T>) => Promise<T | null>;
	create: (input: Schema['CreateScheduleCommand']) => Promise<unknown>;
	materialize: (scheduleId: string) => Promise<Lesson[]>;
	find: (id: string) => Promise<Lesson | null>;
	remove: (id: string) => Promise<unknown>;
}

export interface PlanningActions extends LessonPort {
	subjects: (classId: string) => Promise<Subject[]>;
	createSchedule: (input: {
		classGroupId: string;
		scheduleKind?: TimetableSchedule['scheduleKind'];
		title: string;
		classSubjectId?: string;
		day: PlanningEvent['day'];
		startTime: string;
		endTime: string;
		weekStart: Date;
		isRecurring?: boolean;
		specificDate?: string;
		successMessage?: string;
	}) => Promise<string | null>;
	updateSchedule: (input: {
		scheduleId: string;
		classGroupId: string;
		scheduleKind: TimetableSchedule['scheduleKind'];
		title: string;
		classSubjectId?: string | null;
		day: PlanningEvent['day'];
		startTime: string;
		endTime: string;
		weekStart: Date;
		isRecurring?: boolean;
		specificDate?: string;
		successMessage?: string;
	}) => Promise<boolean>;
	createAssessment: (input: {
		classGroupId: string;
		classSubjectId: string;
		title: string;
		description?: string;
		attachments?: Evaluation['attachments'];
		maxScore: number;
		coefficient?: number;
		kind?: Evaluation['kind'];
		dueAt?: string;
		startsAt?: string;
		endsAt?: string;
		lessonSessionId?: string | null;
		assignedDate?: string;
		successMessage?: string;
	}) => Promise<string | null>;
	updateSession: (input: {
		sessionId: string;
		title: string;
		classSubjectId?: string | null;
		day: PlanningEvent['day'];
		start: string;
		end: string;
		successMessage?: string;
	}) => Promise<boolean>;
	reschedulePlanningSlot: (input: {
		sessionId: string;
		kind: PlanningEvent['kind'];
		scheduleId?: string;
		day: PlanningEvent['day'];
		dayOfWeek: ScheduleDayOfWeek;
		startTime: string;
		endTime: string;
		successMessage?: string;
		errorMessage?: string;
	}) => Promise<boolean>;
}

export interface LessonDraft {
	classGroupId: string;
	title: string;
	classSubjectId?: string;
	scheduleId?: string;
	weekStart: Date;
	day: PlanningEvent['day'];
	start: string;
	end: string;
	successMessage?: string;
}

// The generated materialization response may omit an already existing occurrence.
export async function planLesson(port: LessonPort, input: LessonDraft, current: () => boolean) {
	const schoolId = port.school();
	if (!schoolId || !input.classSubjectId) {
		port.notifyError(port.message(!schoolId ? 'dataState.errorDescription' : 'planning.createSubjectRequired'));
		return null;
	}
	const monday = mondayOfWeekUtc(input.weekStart);
	monday.setUTCDate(monday.getUTCDate() + TIMETABLE_DAY_OFFSET[input.day]);
	const specificDate = monday.toISOString().slice(0, 10);
	const result = await port.mutate({
		current,
		successMessage: input.successMessage,
		errorMessage: port.message('planning.createError'),
		versionKeys: ['planning'],
		request: async () => {
			const scheduleId = input.scheduleId ?? `sched-${port.now().toString(36)}`;
			try {
				if (!input.scheduleId) {
					await port.create({
						id: scheduleId,
						schoolId,
						classGroupId: input.classGroupId,
						scheduleKind: 'lesson',
						title: input.title.trim(),
						isRecurring: false,
						specificDate,
						startTime: input.start,
						endTime: input.end,
						classSubjectId: input.classSubjectId ?? null,
						dayOfWeek: null,
						createdAt: new Date(port.now()).toISOString(),
					});
				}
				if (!current())
					return null;
				const rows = await port.materialize(scheduleId);
				if (!current())
					return null;
				const session = rows.find(row => row.scheduleId === scheduleId)
					?? await port.find(`${scheduleId}:${specificDate}`).catch(() => null);
				if (!session)
					throw new Error(port.message('planning.createMaterializeError'));
				return session.id;
			}
			catch (error) {
				if (current() && !input.scheduleId)
					await port.remove(scheduleId).catch(() => undefined);
				throw error;
			}
		},
	});
	return current() ? result : null;
}
