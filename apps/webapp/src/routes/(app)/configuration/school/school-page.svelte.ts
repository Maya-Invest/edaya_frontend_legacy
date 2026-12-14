import type { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { SchoolSettings, SchoolSettingsService } from './application/settings';
import type { SchoolPageSlice } from './lib/school-helpers';
import { resolvePageLoad } from '$lib/queries/page-status';
import { getContext, setContext } from 'svelte';
import { querySchoolListPage } from './lib/school-queries';

const SCHOOL_PAGE_STATE_KEY = Symbol('school-page-state');
export type { SchoolPageSlice };
export type PublicBrandingPurpose = 'school.logo' | 'school.crest';
type Versions = Pick<RouteVersionSnapshot, 'isStale' | 'markLoaded'>;

export class SchoolPageState {
	slice = $state<SchoolPageSlice | null>(null);
	periodChoices = $state<{ id: string; label: string }[]>([]);
	private revision = 0;

	constructor(private readonly service: SchoolSettingsService & { versions: Versions }) {}

	performUploadSchoolIssuanceAsset = (input: Parameters<SchoolSettingsService['upload']>[0]) => this.service.upload(input);
	performClearSchoolIssuanceAsset = (input: Parameters<SchoolSettingsService['remove']>[0]) => this.service.remove(input);

	clear() {
		this.revision++;
		this.slice = null;
		this.periodChoices = [];
	}

	dispose() {
		this.service.dispose();
		this.clear();
	}

	get school() {
		return this.slice?.school ?? null;
	}

	get raw() {
		return this.slice?.raw ?? null;
	}

	queryListPage() {
		return querySchoolListPage(this);
	}

	async refreshSlice(signal?: AbortSignal) {
		const request = ++this.revision;
		const current = this.service.capture();
		const data = await this.service.read();
		signal?.throwIfAborted();
		if (request === this.revision && current()) {
			this.slice = data;
			this.service.versions.markLoaded();
		}
		return data;
	}

	async invalidateIfStale() {
		if (this.service.versions.isStale())
			await this.refreshSlice();
	}

	periodChoicesQuery = (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => ({}),
		hasItems: () => true,
		load: async (signal) => {
			const schoolId = this.raw?.id;
			if (!schoolId)
				return {};
			const current = this.service.capture();
			const rows = await this.service.periods(schoolId);
			signal.throwIfAborted();
			if (current() && schoolId === this.raw?.id)
				this.periodChoices = rows;
			return {};
		},
	}, request);

	async updateSettings(input: SchoolSettings) {
		if (!this.raw)
			return false;
		return this.service.save(this.raw.id, input, (data) => {
			this.revision++;
			this.slice = data;
		});
	}

	updatePublicBranding(purposes: PublicBrandingPurpose[]) {
		return this.updateSettings({ publicBrandingPurposes: purposes });
	}
}

export function setSchoolPageState(state: SchoolPageState) {
	setContext(SCHOOL_PAGE_STATE_KEY, state);
}
export function getSchoolPageState() {
	return getContext<SchoolPageState>(SCHOOL_PAGE_STATE_KEY);
}
