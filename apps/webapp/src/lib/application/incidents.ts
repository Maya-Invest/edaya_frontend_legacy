import type { components } from '$lib/api/schema';
import type { Incident, IncidentSanctionRow, Student } from '$lib/types/school';

type Schema = components['schemas'];
type Link = Schema['StudentIncidentInvolvement'];
export interface IncidentList {
	incidents: Incident[];
	students: Student[];
}

export interface IncidentRecords {
	appendIncident: (incident: Incident) => void;
	removeIncident: (id: string) => void;
}

interface IncidentEditor extends IncidentRecords {
	restoreIncident: (previous: Incident) => void;
	patchIncident: (id: string, patch: Partial<Incident>) => void;
	findIncident: (id: string) => Incident | undefined;
}

interface Mutation<T> {
	request: () => Promise<T>;
	apply?: () => void;
	rollback?: () => void;
	successMessage?: string;
	onSuccess?: () => Promise<void>;
	current: () => boolean;
}

export interface IncidentPort {
	identity: () => string;
	now: () => string;
	id: () => string;
	record: (input: Schema['RecordIncidentCommand']) => Promise<unknown>;
	involve: (input: Schema['AddStudentInvolvementCommand']) => Promise<unknown>;
	commit: <T>(options: Mutation<T>) => Promise<T | null>;
	list: () => Promise<IncidentList>;
}

export interface EventPort extends IncidentPort {
	read: (id: string) => Promise<Incident | null>;
	lessons: (input: Schema['IncidentLessonOptionsQuery'], signal: AbortSignal) => Promise<Schema['IncidentLessonOptionsResponse']>;
	involvements: (id: string) => Promise<Link[]>;
	sanctions: (id: string, names: Map<string, string>) => Promise<IncidentSanctionRow[]>;
	resolution: (id: string) => Promise<{ incident: Schema['Incident']; involvements: Link[]; disciplinaryActions: Schema['DisciplinaryAction'][] }>;
	update: (input: Schema['UpdateIncidentCommand']) => Promise<unknown>;
	remove: (input: Schema['RemoveIncidentCommand']) => Promise<unknown>;
	resolve: (input: Schema['ResolveIncidentWithOutcomesCommand']) => Promise<unknown>;
	takeOver: (input: Schema['TakeOverTeacherIncidentCommand']) => Promise<unknown>;
	requestId: () => string;
}

type IncidentKind = 'positive' | 'minor_infraction' | 'major_infraction' | 'emergency';

export type IncidentInvolvementRole = 'subject' | 'witness' | 'victim';

export interface ResolveIncidentStudentInput {
	studentId: string;
	role: IncidentInvolvementRole;
	notes?: string | null;
	involvementId?: string;
	disciplinaryActionId?: string;
	sanctionStartsAt?: string;
	sanctionEndsAt?: string;
	sanctionNotes?: string;
}

function incidentCategoryFromKind(kind: IncidentKind): Incident['category'] {
	switch (kind) {
		case 'positive':
			return 'Behavior';
		case 'minor_infraction':
			return 'Tardiness';
		case 'major_infraction':
			return 'Conflict';
		default:
			return 'Other';
	}
}

function incidentSeverityFromKind(kind: IncidentKind): Incident['severity'] {
	switch (kind) {
		case 'positive':
			return 'low';
		case 'minor_infraction':
			return 'low';
		case 'major_infraction':
			return 'medium';
		default:
			return 'high';
	}
}

export interface NewIncident {
	schoolId: string;
	studentId: string;
	classGroupId?: string;
	title: string;
	description: string;
	kind: IncidentKind;
	date?: string;
	lessonSessionId?: string | null;
	successMessage?: string;
}

function capture(port: IncidentPort) {
	const identity = port.identity();
	return () => identity === port.identity();
}

export function incidentService(port: IncidentPort) {
	return {
		identity: port.identity,
		list: port.list,
		async create(state: IncidentRecords, input: NewIncident) {
			const current = capture(port);
			const now = port.now();
			const date = input.date ?? now.slice(0, 10);
			const id = `inc-${input.studentId}-${port.id()}`;
			const title = input.title.trim();
			const optimistic: Incident = {
				id,
				studentId: input.studentId,
				involvedStudentIds: [input.studentId],
				involvedCount: 1,
				date,
				category: incidentCategoryFromKind(input.kind),
				severity: incidentSeverityFromKind(input.kind),
				summary: title,
				title,
				description: input.description,
				kind: input.kind,
				lessonSessionId: input.lessonSessionId,
				status: 'open',
			};
			return port.commit({
				current,
				request: async () => {
					await port.record({
						id,
						schoolId: input.schoolId,
						title,
						description: input.description.trim(),
						date,
						kind: input.kind,
						classGroupId: input.classGroupId ?? null,
						lessonSessionId: input.lessonSessionId ?? null,
						createdAt: now,
					});
					if (!current())
						throw new Error('Incident scope changed');
					await port.involve({
						id: `involv-${id}-${input.studentId}`,
						incidentId: id,
						studentId: input.studentId,
						role: 'subject',
						notes: null,
						createdAt: now,
					});
					return id;
				},
				successMessage: input.successMessage,
				apply: () => state.appendIncident(optimistic),
				rollback: () => state.removeIncident(id),
			});
		},
	};
}

export function eventService(port: EventPort) {
	async function updateIncidentOnPage(
		state: IncidentEditor,
		input: {
			incidentId: string;
			title: string;
			description: string;
			kind: IncidentKind;
			date?: string;
			lessonSessionId?: string | null;
			successMessage?: string;
		},
	): Promise<boolean> {
		const previous = state.findIncident(input.incidentId);
		if (!previous) {
			return false;
		}

		const patch = {
			summary: input.title.trim(),
			title: input.title.trim(),
			description: input.description,
			kind: input.kind,
			lessonSessionId: input.lessonSessionId,
			date: input.date ?? previous.date,
			category: incidentCategoryFromKind(input.kind),
			severity: incidentSeverityFromKind(input.kind),
		};

		const result = await port.commit({
			current: capture(port),
			request: () => port.update({
				incidentId: input.incidentId,
				title: input.title.trim(),
				description: input.description.trim(),
				kind: input.kind,
				...(input.date !== undefined ? { date: input.date } : {}),
				...(input.lessonSessionId !== undefined ? { lessonSessionId: input.lessonSessionId } : {}),
			}),
			successMessage: input.successMessage,
			apply: () => {
				state.patchIncident(input.incidentId, patch);
			},
			rollback: () => {
				state.restoreIncident(previous);
			},
		});

		return result !== null;
	}

	async function resolveIncidentWithOutcomesOnPage(
		state: IncidentEditor,
		input: {
			incidentId: string;
			resolutionNotes?: string;
			involvedStudents: ResolveIncidentStudentInput[];
			successMessage?: string;
		},
	): Promise<boolean> {
		const previous = state.findIncident(input.incidentId);
		if (!previous) {
			return false;
		}

		const now = port.now();
		const involvedStudents = input.involvedStudents.map(entry => ({
			id: entry.involvementId ?? `involv-${input.incidentId}-${entry.studentId}`,
			studentId: entry.studentId,
			role: entry.role,
			notes: entry.notes === undefined ? undefined : entry.notes?.trim() || null,
			createdAt: now,
		}));
		const sanctions = input.involvedStudents
			.filter(entry => entry.disciplinaryActionId)
			.map((entry, index) => ({
				id: `sda-${input.incidentId}-${entry.studentId}-${index}`,
				studentId: entry.studentId,
				disciplinaryActionId: entry.disciplinaryActionId!,
				startsAt: entry.sanctionStartsAt ? new Date(entry.sanctionStartsAt).toISOString() : undefined,
				endsAt: entry.sanctionEndsAt ? new Date(entry.sanctionEndsAt).toISOString() : undefined,
				notes: entry.sanctionNotes?.trim() || null,
				createdAt: now,
			}));

		const result = await port.commit({
			current: capture(port),
			request: () => port.resolve({
				incidentId: input.incidentId,
				resolutionNotes: input.resolutionNotes?.trim() || undefined,
				involvedStudents,
				sanctions: sanctions.length > 0 ? sanctions : undefined,
			}),
			successMessage: input.successMessage,
			apply: () => {
				state.patchIncident(input.incidentId, { status: 'resolved' });
			},
			rollback: () => {
				state.patchIncident(input.incidentId, { status: previous.status });
			},
		});

		return result !== null;
	}

	async function deleteIncidentOnPage(
		state: IncidentEditor,
		incidentId: string,
		opts?: { successMessage?: string },
	): Promise<boolean> {
		const previous = state.findIncident(incidentId);
		if (!previous) {
			return false;
		}

		const result = await port.commit({
			current: capture(port),
			request: () => port.remove({ incidentId }),
			successMessage: opts?.successMessage,
			apply: () => {
				state.removeIncident(incidentId);
			},
			rollback: () => {
				state.appendIncident(previous);
			},
		});

		return result !== null;
	}

	return {
		...incidentService(port),
		lessons: port.lessons,
		read: port.read,
		resolution: port.resolution,
		async detail(id: string, names: Map<string, string>) {
			const [involvements, sanctions] = await Promise.all([port.involvements(id), port.sanctions(id, names)]);
			return { involvements, sanctions };
		},
		async takeOver(incidentId: string, refresh: () => Promise<void>) {
			return await port.commit({
				request: () => port.takeOver({ requestId: port.requestId(), incidentId }),
				onSuccess: refresh,
				current: capture(port),
			}) !== null;
		},
		update: updateIncidentOnPage,
		resolve: resolveIncidentWithOutcomesOnPage,
		remove: deleteIncidentOnPage,
	};
}
