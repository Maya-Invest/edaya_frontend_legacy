import type { AnnouncementPeople, AnnouncementPersonRef } from '$lib/api/announcements-data';
import type { components } from '$lib/api/schema';
import type { Announcement, AnnouncementPriority, AnnouncementTarget, AnnouncementTargetKind } from '$lib/types/school';

type Schema = components['schemas'];
type Delivery = Schema['MessageDelivery'];
interface Changes {
	findAnnouncement: (id: string) => Announcement | undefined;
	appendAnnouncement: (value: Announcement) => void;
	removeAnnouncement: (id: string) => void;
	patchAnnouncement: (id: string, data: Partial<Announcement>) => void;
	appendAnnouncementTarget: (id: string, data: AnnouncementTarget) => void;
	removeAnnouncementTarget: (id: string, targetId: string) => void;
}

export interface AnnouncementPort {
	scope: () => { identity: string; schoolId: string | null; actor: string | null; year: string | null; permitted: boolean };
	now: () => number;
	error: (key: 'dataState.errorDescription' | 'announcements.publishNeedsTargets') => void;
	navigate: (href: string) => void;
	list: (signal?: AbortSignal) => Promise<Announcement[]>;
	deliveries: (id: string, signal: AbortSignal) => Promise<Delivery[]>;
	people: (schoolId: string, year: string | null, refs: readonly AnnouncementPersonRef[], signal: AbortSignal) => Promise<AnnouncementPeople>;
	recipient: (ref: AnnouncementPersonRef, people: AnnouncementPeople) => string | undefined;
	createAnnouncement: (input: Schema['CreateAnnouncementCommand']) => Promise<unknown>;
	updateAnnouncement: (input: Schema['UpdateAnnouncementCommand']) => Promise<unknown>;
	addTarget: (input: Schema['AddAnnouncementTargetCommand']) => Promise<unknown>;
	removeAnnouncementTarget: (input: Schema['RemoveAnnouncementTargetCommand']) => Promise<unknown>;
	publishAnnouncement: (input: Schema['PublishAnnouncementCommand']) => Promise<unknown>;
	archiveAnnouncement: (input: Schema['ArchiveAnnouncementCommand']) => Promise<unknown>;
	removeAnnouncement: (input: Schema['RemoveAnnouncementCommand']) => Promise<unknown>;
	commit: (options: {
		request: () => Promise<unknown>;
		current: () => boolean;
		apply: () => void;
		rollback: () => void;
		successMessage?: string;
	}) => Promise<unknown | null>;
}

export function emptyPeople(): AnnouncementPeople {
	return { guardians: new Map(), students: new Map(), staff: new Map() };
}

export function announcementService(port: AnnouncementPort) {
	let disposed = false;
	function current() {
		const { identity } = port.scope();
		return () => !disposed && identity === port.scope().identity;
	}

	async function commit(options: Omit<Parameters<AnnouncementPort['commit']>[0], 'current'>) {
		const active = current();
		if (!active())
			return null;
		const result = await port.commit({ ...options, current: active });
		return active() ? result : null;
	}

	async function deliveries(id: string, signal: AbortSignal) {
		const { schoolId, year } = port.scope();
		const active = current();
		const rows = await port.deliveries(id, signal);
		signal.throwIfAborted();
		if (!active())
			return [];
		const refs = rows.map(row => ({ kind: row.recipientKind, id: row.recipientId }));
		const people = await port.people(schoolId ?? '', year, refs, signal).catch(emptyPeople);
		signal.throwIfAborted();
		return active() ? rows.map((row, index) => ({ ...row, recipientName: port.recipient(refs[index]!, people) })) : [];
	}
	async function createAnnouncementOnPage(
		state: Changes,
		input: {
			title: string;
			content: string;
			priority: AnnouncementPriority;
			successMessage?: string;
		},
	): Promise<string | null> {
		const schoolId = port.scope().schoolId;
		if (!schoolId) {
			port.error('dataState.errorDescription');
			return null;
		}

		const announcementId = `ann-${port.now().toString(36)}`;
		const optimistic: Announcement = {
			id: announcementId,
			title: input.title.trim(),
			content: input.content.trim(),
			status: 'draft',
			priority: input.priority,
			createdAt: new Date(port.now()).toISOString(),
			createdBy: port.scope().actor ?? undefined,
			targets: [],
		};

		const result = await commit({
			request: () => port.createAnnouncement({
				id: announcementId,
				schoolId,
				title: input.title.trim(),
				content: input.content.trim(),
				priority: input.priority,
				createdBy: port.scope().actor ?? undefined,
				createdAt: new Date(port.now()).toISOString(),
			}),
			successMessage: input.successMessage,
			apply: () => {
				state.appendAnnouncement(optimistic);
			},
			rollback: () => {
				state.removeAnnouncement(announcementId);
			},
		});

		return result ? announcementId : null;
	}

	async function updateAnnouncementOnPage(
		state: Changes,
		input: {
			announcementId: string;
			title: string;
			content: string;
			priority: AnnouncementPriority;
			successMessage?: string;
		},
	): Promise<boolean> {
		const schoolId = port.scope().schoolId;
		const previous = state.findAnnouncement(input.announcementId);
		if (!schoolId || !previous || previous.status !== 'draft') {
			port.error('dataState.errorDescription');
			return false;
		}

		const patch = {
			title: input.title.trim(),
			content: input.content.trim(),
			priority: input.priority,
		};

		const result = await commit({
			request: () => port.updateAnnouncement({
				announcementId: input.announcementId,
				...patch,
			}),
			successMessage: input.successMessage,
			apply: () => {
				state.patchAnnouncement(input.announcementId, patch);
			},
			rollback: () => {
				state.patchAnnouncement(input.announcementId, previous);
			},
		});

		return result !== null;
	}

	async function addAnnouncementTargetOnPage(
		state: Changes,
		input: {
			announcementId: string;
			targetKind: AnnouncementTargetKind;
			targetId?: string;
			successMessage?: string;
		},
	): Promise<boolean> {
		const previous = state.findAnnouncement(input.announcementId);
		if (!previous || previous.status !== 'draft') {
			port.error('dataState.errorDescription');
			return false;
		}

		const targetId = `tgt-${port.now().toString(36)}`;
		const optimistic: AnnouncementTarget = {
			id: targetId,
			announcementId: input.announcementId,
			targetKind: input.targetKind,
			targetId: input.targetId,
		};

		const result = await commit({
			request: () => port.addTarget({
				id: targetId,
				announcementId: input.announcementId,
				targetKind: input.targetKind,
				targetId: input.targetId,
				createdAt: new Date(port.now()).toISOString(),
			}),
			successMessage: input.successMessage,
			apply: () => {
				state.appendAnnouncementTarget(input.announcementId, optimistic);
			},
			rollback: () => {
				state.removeAnnouncementTarget(input.announcementId, targetId);
			},
		});

		return result !== null;
	}

	async function removeAnnouncementTargetOnPage(
		state: Changes,
		input: {
			announcementId: string;
			targetId: string;
			successMessage?: string;
		},
	): Promise<boolean> {
		const previous = state.findAnnouncement(input.announcementId);
		const removed = previous?.targets.find(target => target.id === input.targetId);
		if (!previous || previous.status !== 'draft' || !removed) {
			port.error('dataState.errorDescription');
			return false;
		}

		const result = await commit({
			request: () => port.removeAnnouncementTarget({ announcementTargetId: input.targetId }),
			successMessage: input.successMessage,
			apply: () => {
				state.removeAnnouncementTarget(input.announcementId, input.targetId);
			},
			rollback: () => {
				state.appendAnnouncementTarget(input.announcementId, removed);
			},
		});

		return result !== null;
	}

	async function publishAnnouncementOnPage(
		state: Changes,
		input: {
			announcementId: string;
			successMessage?: string;
		},
	): Promise<boolean> {
		const previous = state.findAnnouncement(input.announcementId);
		if (!previous || previous.status !== 'draft' || previous.targets.length === 0) {
			port.error('announcements.publishNeedsTargets');
			return false;
		}

		const result = await commit({
			request: () => port.publishAnnouncement({
				announcementId: input.announcementId,
			}),
			successMessage: input.successMessage,
			apply: () => {
				state.patchAnnouncement(input.announcementId, {
					status: 'published',
					publishedAt: new Date(port.now()).toISOString(),
				});
			},
			rollback: () => {
				state.patchAnnouncement(input.announcementId, {
					status: previous.status,
					publishedAt: previous.publishedAt,
				});
			},
		});

		return result !== null;
	}

	async function archiveAnnouncementOnPage(
		state: Changes,
		input: {
			announcementId: string;
			successMessage?: string;
		},
	): Promise<boolean> {
		const previous = state.findAnnouncement(input.announcementId);
		if (!previous || previous.status !== 'published') {
			port.error('dataState.errorDescription');
			return false;
		}

		const result = await commit({
			request: () => port.archiveAnnouncement({
				announcementId: input.announcementId,
			}),
			successMessage: input.successMessage,
			apply: () => {
				state.patchAnnouncement(input.announcementId, {
					status: 'archived',
				});
			},
			rollback: () => {
				state.patchAnnouncement(input.announcementId, {
					status: previous.status,
				});
			},
		});

		return result !== null;
	}

	async function deleteAnnouncementOnPage(
		state: Changes,
		announcementId: string,
		opts?: { successMessage?: string },
	): Promise<boolean> {
		const previous = state.findAnnouncement(announcementId);
		if (!previous) {
			return false;
		}

		const result = await commit({
			request: () => port.removeAnnouncement({ announcementId }),
			successMessage: opts?.successMessage,
			apply: () => {
				state.removeAnnouncement(announcementId);
			},
			rollback: () => {
				state.appendAnnouncement(previous);
			},
		});

		return result !== null;
	}

	return {
		current,
		deliveries,
		scope: port.scope,
		people: port.people,
		list: port.list,
		navigate: port.navigate,
		createAnnouncementOnPage,
		updateAnnouncementOnPage,
		addAnnouncementTargetOnPage,
		removeAnnouncementTargetOnPage,
		publishAnnouncementOnPage,
		archiveAnnouncementOnPage,
		deleteAnnouncementOnPage,
		dispose() { disposed = true; },
	};
}

export type AnnouncementService = ReturnType<typeof announcementService>;
