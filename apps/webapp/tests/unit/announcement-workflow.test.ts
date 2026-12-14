import type { Announcement } from '../../src/lib/types/school';
import type { AnnouncementPort } from '../../src/routes/(app)/school/announcements/application/announcements';
import { deferred, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { announcementService, emptyPeople } from '../../src/routes/(app)/school/announcements/application/announcements';

const { AnnouncementsPageState } = await import('../../src/routes/(app)/school/announcements/announcements-page.svelte');
const draft = { title: ' Notice ', content: ' Open on Monday ', priority: 'normal' as const };

function setup(overrides: Partial<AnnouncementPort> = {}) {
	const scope = { identity: 'school|actor', schoolId: 'school', actor: 'actor', year: 'year', permitted: true };
	const errors: string[] = [];
	const writes: unknown[] = [];
	let reject = false;
	const save = async (input: unknown) => {
		writes.push(input);
		if (reject)
			throw new Error('offline');
		return input;
	};
	const service = announcementService({
		scope: () => scope,
		now: testClock().now,
		error: key => errors.push(key),
		navigate: () => {},
		list: async () => [],
		deliveries: async () => [],
		people: async () => emptyPeople(),
		recipient: () => undefined,
		createAnnouncement: save,
		updateAnnouncement: save,
		addTarget: save,
		removeAnnouncementTarget: save,
		publishAnnouncement: save,
		archiveAnnouncement: save,
		removeAnnouncement: save,
		async commit({ request, current, apply, rollback }) {
			apply();
			try {
				return await request();
			}
			catch {
				if (current())
					rollback();
				return null;
			}
		},
		...overrides,
	});
	const state = new AnnouncementsPageState(() => new URL('http://local/school/announcements'), {
		...service,
		versions: { markLoaded() {}, hasLoaded: () => false, isStale: () => false },
	});
	return {
		state,
		scope,
		writes,
		errors,
		offline(value: boolean) {
			reject = value;
		},
	};
}

test('school notices require an audience and keep the draft editable after a rejected publication', async () => {
	const { state, errors, offline, writes } = setup();
	const announcementId = (await state.createAnnouncement(draft))!;
	expect(writes[0]).toMatchObject({ id: announcementId, title: 'Notice', content: 'Open on Monday', schoolId: 'school', createdBy: 'actor' });
	expect(await state.publishAnnouncement({ announcementId })).toBe(false);
	expect(errors).toEqual(['announcements.publishNeedsTargets']);
	expect(writes).toHaveLength(1);
	await state.addTarget({ announcementId, targetKind: 'school' });
	offline(true);
	expect(await state.publishAnnouncement({ announcementId })).toBe(false);
	expect(state.findAnnouncement(announcementId)?.status).toBe('draft');
	offline(false);
	expect(await state.publishAnnouncement({ announcementId })).toBe(true);
	expect(await state.updateAnnouncement({ ...draft, announcementId })).toBe(false);
	expect(await state.archiveAnnouncement({ announcementId })).toBe(true);
	expect(state.findAnnouncement(announcementId)?.status).toBe('archived');
	state.dispose();
});

test('rejected creation, target removal, title edits and deletion roll back the visible changes', async () => {
	const { state, offline } = setup();
	offline(true);
	expect(await state.createAnnouncement(draft)).toBeNull();
	expect(state.announcements).toEqual([]);
	offline(false);
	const announcementId = (await state.createAnnouncement(draft))!;
	await state.addTarget({ announcementId, targetKind: 'school' });
	const target = state.announcements[0].targets[0];
	offline(true);
	expect(await state.removeTarget({ announcementId, targetId: target.id })).toBe(false);
	expect(await state.updateAnnouncement({ ...draft, title: 'Replacement', announcementId })).toBe(false);
	expect(await state.deleteAnnouncement(announcementId)).toBe(false);
	expect(state.announcements[0].title).toBe('Notice');
	expect(state.announcements[0].targets.map(item => [item.id, item.announcementId, item.targetKind, item.targetId])).toEqual([[target.id, announcementId, 'school', undefined]]);
	state.dispose();
});

test('a late list response cannot replace a newer list, a different school, or a disposed route', async () => {
	const pending = deferred<Announcement[]>();
	const { state, scope } = setup({ list: () => pending.promise });
	const earlier = state.refreshSlice();
	const newer = state.refreshSlice();
	scope.identity = 'other-school';
	pending.resolve([{ id: 'old-school' } as Announcement]);
	await Promise.all([earlier, newer]);
	expect(state.announcements).toEqual([]);
	const last = state.refreshSlice();
	state.dispose();
	await last;
	expect(state.announcements).toEqual([]);
});

test('a newer refresh wins even when the first request arrives last', async () => {
	const first = deferred<Announcement[]>();
	let requests = 0;
	const { state } = setup({ list: () => ++requests === 1 ? first.promise : Promise.resolve([]) });
	const earlier = state.refreshSlice();
	await state.refreshSlice();
	first.resolve([{ id: 'stale' } as Announcement]);
	await earlier;
	expect(state.announcements).toEqual([]);
	state.dispose();
});
