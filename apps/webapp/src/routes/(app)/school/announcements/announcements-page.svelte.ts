import type { components } from '$lib/api/schema';
import type { AnnouncementListFilters } from '$lib/list/list-url-filters';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { Announcement, AnnouncementTarget } from '$lib/types/school';
import type { AnnouncementService } from './application/announcements';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { readAnnouncementListFilters, writeAnnouncementListFilters } from '$lib/list/list-url-filters';
import { resolvePageLoad } from '$lib/queries/page-status';
import { getContext, setContext } from 'svelte';
import { emptyPeople } from './application/announcements';

import { announcementDetailIdFromUrl } from './lib/announcement-selectors';
import { ensureAnnouncementDrawerSelection, querySchoolAnnouncementsPage } from './lib/announcements-queries';

interface Dependencies extends AnnouncementService {
	versions: { markLoaded: () => void; hasLoaded: () => boolean; isStale: () => boolean };
}
const ANNOUNCEMENTS_PAGE_STATE_KEY = Symbol('announcements-page-state');
export class AnnouncementsPageState {
	queryDeliveries = (announcementId: string, url: URL, request?: PageQueryRequest) =>
		resolvePageLoad(
			url,
			{
				empty: () => ({ deliveries: [] as (components['schemas']['MessageDelivery'] & { recipientName?: string })[] }),
				hasItems: () => true,
				load: async signal => ({ deliveries: await this.service.deliveries(announcementId, signal) }),
			},
			request,
		);

	announcements = $state<Announcement[]>([]);
	targetPeople = $state.raw(emptyPeople());

	watchTargetPeople(targets: readonly AnnouncementTarget[]) {
		const { schoolId, year, permitted, actor } = this.service.scope();
		const active = this.service.current();
		const controller = new AbortController();
		const refs = targets.map(target => ({ kind: target.targetKind, id: target.targetId }));
		this.targetPeople = emptyPeople();
		if (schoolId && permitted && actor) {
			void this.service
				.people(schoolId, year, refs, controller.signal)
				.then((people) => {
					if (!controller.signal.aborted && active())
						this.targetPeople = people;
				})
				.catch(() => {
					/* Target IDs remain visible without optional labels. */
				});
		}
		return () => controller.abort();
	}

	readonly filters: ListFiltersState<AnnouncementListFilters>;

	private request = 0;
	constructor(
		private readonly getUrl: () => URL,
		private readonly service: Dependencies,
	) {
		this.filters = new ListFiltersState(
			{
				getUrl,
				write: writeAnnouncementListFilters,
				manualDisposal: true,
				goto: service.navigate,
			},
			() => readAnnouncementListFilters(getUrl()),
		);
	}

	get selectedId() {
		return announcementDetailIdFromUrl(this.getUrl());
	}

	get selected() {
		const id = this.selectedId;
		if (!id) {
			return undefined;
		}
		return this.findAnnouncement(id);
	}

	findAnnouncement(id: string): Announcement | undefined {
		return this.announcements.find(announcement => announcement.id === id);
	}

	seed(data: { announcements: Announcement[] }) {
		this.announcements = data.announcements;
		this.service.versions.markLoaded();
	}

	appendAnnouncement(announcement: Announcement) {
		this.announcements = [announcement, ...this.announcements.filter(entry => entry.id !== announcement.id)];
	}

	removeAnnouncement(id: string) {
		this.announcements = this.announcements.filter(announcement => announcement.id !== id);
	}

	patchAnnouncement(id: string, patch: Partial<Announcement>) {
		this.announcements = this.announcements.map(announcement => (announcement.id === id ? { ...announcement, ...patch } : announcement));
	}

	appendAnnouncementTarget(announcementId: string, target: AnnouncementTarget) {
		this.announcements = this.announcements.map((announcement) => {
			if (announcement.id !== announcementId) {
				return announcement;
			}
			return {
				...announcement,
				targets: [...announcement.targets.filter(entry => entry.id !== target.id), target],
			};
		});
	}

	removeAnnouncementTarget(announcementId: string, targetId: string) {
		this.announcements = this.announcements.map((announcement) => {
			if (announcement.id !== announcementId) {
				return announcement;
			}
			return {
				...announcement,
				targets: announcement.targets.filter(target => target.id !== targetId),
			};
		});
	}

	dispose() {
		this.request++;
		this.filters.dispose();
		this.service.dispose();
	}

	async refreshSlice(signal?: AbortSignal) {
		const request = ++this.request;
		const active = this.service.current();
		const announcements = await this.service.list(signal);
		signal?.throwIfAborted();
		if (active() && request === this.request)
			this.seed({ announcements });
	}

	async invalidateIfStale() {
		if (!this.service.versions.hasLoaded() || !this.service.versions.isStale()) {
			return;
		}
		await this.refreshSlice();
	}

	hydrateFiltersFromUrl() {
		this.filters.hydrate(readAnnouncementListFilters(this.getUrl()));
	}

	queryListPage() {
		return querySchoolAnnouncementsPage(this);
	}

	ensureDrawerSelection(announcementId: string) {
		return ensureAnnouncementDrawerSelection(this, announcementId);
	}

	createAnnouncement(input: Parameters<AnnouncementService['createAnnouncementOnPage']>[1]) {
		return this.service.createAnnouncementOnPage(this, input);
	}

	updateAnnouncement(input: Parameters<AnnouncementService['updateAnnouncementOnPage']>[1]) {
		return this.service.updateAnnouncementOnPage(this, input);
	}

	addTarget(input: Parameters<AnnouncementService['addAnnouncementTargetOnPage']>[1]) {
		return this.service.addAnnouncementTargetOnPage(this, input);
	}

	removeTarget(input: Parameters<AnnouncementService['removeAnnouncementTargetOnPage']>[1]) {
		return this.service.removeAnnouncementTargetOnPage(this, input);
	}

	publishAnnouncement(input: Parameters<AnnouncementService['publishAnnouncementOnPage']>[1]) {
		return this.service.publishAnnouncementOnPage(this, input);
	}

	archiveAnnouncement(input: Parameters<AnnouncementService['archiveAnnouncementOnPage']>[1]) {
		return this.service.archiveAnnouncementOnPage(this, input);
	}

	deleteAnnouncement(id: string, options?: { successMessage?: string }) {
		return this.service.deleteAnnouncementOnPage(this, id, options);
	}
}
export function setAnnouncementsPageState(state: AnnouncementsPageState) {
	setContext(ANNOUNCEMENTS_PAGE_STATE_KEY, state);
}
export function getAnnouncementsPageState(): AnnouncementsPageState {
	return getContext<AnnouncementsPageState>(ANNOUNCEMENTS_PAGE_STATE_KEY);
}
