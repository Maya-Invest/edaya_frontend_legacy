import type { components } from '$lib/api/schema';
import type { PlanningEvent } from '$lib/types/school';
import type { LogbookSave, SessionDetail } from '$lib/types/session-detail';
import type { TimetableRouteMutationOptions } from '../../../../lib/timetable-route-mutation';

type Schema = components['schemas'];
type Entry = Schema['SaveTeacherLogbookCommand'];
type Correction = Entry & { reason: string };

export interface LogbookPort {
	identity: () => string;
	subject: () => string | undefined | null;
	nextId: () => string;
	message: (key: string) => string;
	read: (event: Pick<PlanningEvent, 'id' | 'kind'>, signal: AbortSignal) => Promise<SessionDetail | null>;
	workflow: (proposal: Entry['proposal']) => Promise<Schema['TeacherWorkflowEligibilityResponse']>;
	save: (input: Entry) => Promise<unknown>;
	requestCorrection: (input: Correction) => Promise<unknown>;
	reviseCorrection: (input: Correction & { correctionId: string }) => Promise<unknown>;
	validate: (input: { requestId: string; lessonSessionIds: string[] }) => Promise<unknown>;
	mutate: <T>(options: TimetableRouteMutationOptions<T>) => Promise<T | null>;
}

export function teachingLog(port: LogbookPort) {
	return {
		async editor(targetId: string) {
			const subjectId = port.subject();
			const state = await port.workflow({ workflow: 'logbook', formatVersion: 2, targetId, sessionNote: null, progress: [] });
			const pending = state.corrections.find(row => row.status === 'pending');
			return { ...state, editable: !pending || pending.authorSubjectId === subjectId };
		},
		async save(input: LogbookSave) {
			const proposal: Entry['proposal'] = { workflow: 'logbook', formatVersion: 2, targetId: input.sessionId, sessionNote: input.sessionNote, progress: input.progress };
			const body = { requestId: input.requestId, expectedVersion: input.expectedVersion, proposal };
			if (input.reason && input.correctionId)
				await port.reviseCorrection({ ...body, reason: input.reason, correctionId: input.correctionId });
			else if (input.reason)
				await port.requestCorrection({ ...body, reason: input.reason });
			else
				await port.save(body);
			return true;
		},
		validate: (lessonSessionIds: string[]) => port.validate({ requestId: port.nextId(), lessonSessionIds }),
	};
}
