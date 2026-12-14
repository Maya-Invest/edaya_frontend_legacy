import type {
	FamilyFeedbackAggregate,
	FamilyFeedbackCampaign,
	FamilyFeedbackCampaignDetail,
	FamilyFeedbackComment,
	FamilyFeedbackTarget,
	StaffFeedbackOptions,
} from '$lib/api/family-feedback-types';
import type { FamilyFeedbackListFilters } from '$lib/list/list-url-filters';
import type { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import type { CampaignService } from './application/campaigns';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { readFamilyFeedbackListFilters, writeFamilyFeedbackListFilters } from '$lib/list/list-url-filters';
import { getContext, setContext } from 'svelte';
import { FamilyFeedbackHistory } from './lib/family-feedback-history.svelte';
import {
	ensureFamilyFeedbackDrawerSelection,
	querySchoolFamilyFeedbackPage,
} from './lib/family-feedback-queries';
import { familyFeedbackDetailIdFromUrl } from './lib/family-feedback-selectors';

const FAMILY_FEEDBACK_PAGE_STATE_KEY = Symbol('family-feedback-page-state');

export class FamilyFeedbackPageState {
	previewAudience = (...args: Parameters<CampaignService['preview']>) => this.service.preview(...args);
	private optionsRequest = 0;
	private commentsRequest = 0;
	private aggregateRequest = 0;
	private detail = $state<FamilyFeedbackCampaignDetail>();
	private loadedScope = $state<string>();

	readonly history: FamilyFeedbackHistory;

	options = $state<StaffFeedbackOptions>();
	optionsStatus = $state<'loading' | 'ready' | 'error' | 'denied'>('loading');

	comments = $state<FamilyFeedbackComment[]>([]);
	commentsTargetId = $state<string | undefined>(undefined);
	commentsStatus = $state<'ready' | 'loading' | 'error'>('ready');
	aggregate = $state<FamilyFeedbackAggregate | undefined>(undefined);
	aggregateStatus = $state<'ready' | 'loading' | 'error'>('ready');
	reviewCampaignId = $state<string | undefined>(undefined);

	readonly filters: ListFiltersState<FamilyFeedbackListFilters>;

	private readonly versions: Pick<RouteVersionSnapshot, 'capture' | 'hasLoaded' | 'markLoaded' | 'isStale'>;

	constructor(
		private readonly getUrl: () => URL,
		private readonly service: CampaignService & { versions: FamilyFeedbackPageState['versions'] },
	) {
		this.versions = service.versions;
		this.history = new FamilyFeedbackHistory(service, () => ({
			...readFamilyFeedbackListFilters(this.getUrl()),
			...service.context(),
			scope: this.optionScope,
		}), () => {
			this.clearDetail();
			this.clearOptions();
			if (!this.history.denied)
				this.detailReload++;
		});
		this.filters = new ListFiltersState(
			{
				getUrl,
				write: writeFamilyFeedbackListFilters,
				goto: service.navigate,
				manualDisposal: true,
			},
			() => readFamilyFeedbackListFilters(getUrl()),
		);
	}

	get selectedId() {
		return familyFeedbackDetailIdFromUrl(this.getUrl());
	}

	get selected(): FamilyFeedbackCampaignDetail | undefined {
		const id = this.selectedId;
		if (!id) {
			return undefined;
		}
		return this.findCampaign(id);
	}

	findCampaign(id: string): FamilyFeedbackCampaignDetail | undefined {
		return this.loadedScope === this.optionScope && this.detail?.id === id ? this.detail : undefined;
	}

	campaignTitle(campaign: Pick<FamilyFeedbackCampaign, 'id' | 'title'>): string {
		return campaign.title || campaign.id;
	}

	readCampaign(id: string, signal?: AbortSignal) {
		return this.service.read(id, signal);
	}

	get optionScope() {
		return this.service.scope();
	}

	clearOptions() {
		this.optionsRequest++;
		this.options = undefined;
		this.optionsStatus = 'loading';
	}

	readOptions(signal: AbortSignal, q?: string): Promise<StaffFeedbackOptions> {
		return this.service.options(signal, q);
	}

	handleOptionsDenial(error: unknown) {
		if (!this.service.denied(error)) {
			return false;
		}
		this.clearOptions();
		this.optionsStatus = 'denied';
		return true;
	}

	async loadOptions(signal: AbortSignal) {
		const scope = this.optionScope;
		this.clearOptions();
		const request = this.optionsRequest;
		try {
			const page = await this.readOptions(signal);
			if (signal.aborted || request !== this.optionsRequest || scope !== this.optionScope) {
				return;
			}
			this.options = page;
			this.optionsStatus = 'ready';
		}
		catch (error) {
			if (!signal.aborted && request === this.optionsRequest && scope === this.optionScope && !this.handleOptionsDenial(error))
				this.optionsStatus = 'error';
		}
	}

	appendCampaign(campaign: FamilyFeedbackCampaignDetail) {
		this.detail = campaign;
		this.loadedScope = this.optionScope;
	}

	detailGeneration = 0;
	detailReload = $state(0);

	clearDetail() {
		this.detailGeneration++;
		this.commentsRequest++;
		this.aggregateRequest++;
		this.detail = undefined;
		this.reviewCampaignId = undefined;
		this.commentsTargetId = undefined;
		this.comments = [];
		this.commentsStatus = 'ready';
		this.aggregate = undefined;
		this.aggregateStatus = 'ready';
	}

	patchCampaign(id: string, patch: Partial<FamilyFeedbackCampaignDetail>) {
		const current = this.findCampaign(id);
		if (!current)
			return;
		this.detail = { ...current, ...patch };
		if (
			this.detail.status !== current.status
			|| this.detail.title !== current.title
			|| this.detail.opensAt !== current.opensAt
			|| this.detail.closesAt !== current.closesAt
		) {
			void this.refreshSlice().catch(() => {});
		}
	}

	patchTarget(campaignId: string, updated: FamilyFeedbackTarget) {
		const current = this.findCampaign(campaignId);
		if (!current)
			return;
		this.detail = {
			...current,
			targets: current.targets.map(target => target.id === updated.id ? { ...target, ...updated } : target),
		};
		if (this.aggregate && this.aggregate.campaignId === campaignId) {
			this.aggregate = {
				...this.aggregate,
				targets: this.aggregate.targets.map(target =>
					target.targetId === updated.id
						? { ...target, themes: updated.themeDraft }
						: target,
				),
			};
		}
	}

	async loadComments(campaignId: string, targetId: string, signal?: AbortSignal) {
		const scope = this.optionScope;
		this.reviewCampaignId = campaignId;
		this.commentsTargetId = targetId;
		const request = ++this.commentsRequest;
		const current = () => !signal?.aborted && request === this.commentsRequest && scope === this.optionScope
			&& this.reviewCampaignId === campaignId && this.commentsTargetId === targetId;
		const authorized = () => {
			if (this.service.canModerate())
				return true;
			this.comments = [];
			this.commentsStatus = 'ready';
			return false;
		};
		if (!authorized())
			return;
		this.commentsStatus = 'loading';
		try {
			const comments = await this.service.comments(campaignId, targetId, signal);
			if (!current() || !authorized())
				return;
			this.comments = comments;
			this.commentsStatus = 'ready';
		}
		catch {
			if (!current() || !authorized())
				return;
			this.comments = [];
			this.commentsStatus = 'error';
		}
	}

	async loadAggregates(campaignId: string, signal?: AbortSignal) {
		const scope = this.optionScope;
		this.reviewCampaignId = campaignId;
		const request = ++this.aggregateRequest;
		const current = () => !signal?.aborted && request === this.aggregateRequest && this.reviewCampaignId === campaignId && scope === this.optionScope;
		const campaign = this.findCampaign(campaignId);
		if (!campaign || (campaign.status !== 'closed' && campaign.status !== 'published' && campaign.status !== 'archived')) {
			this.aggregate = undefined;
			this.aggregateStatus = 'ready';
			return;
		}
		this.aggregateStatus = 'loading';
		try {
			const aggregate = await this.service.results(campaignId, signal);
			if (!current()) {
				return;
			}
			this.aggregate = aggregate;
			this.aggregateStatus = 'ready';
		}
		catch {
			if (!current()) {
				return;
			}
			this.aggregate = undefined;
			this.aggregateStatus = 'error';
		}
	}

	async refreshSlice(signal?: AbortSignal) {
		const version = this.versions.capture();
		if (await this.history.refresh(signal))
			this.versions.markLoaded(version);
	}

	async invalidateIfStale() {
		if (!this.versions.hasLoaded() || !this.versions.isStale()) {
			return;
		}
		await this.refreshSlice();
		const selected = this.selectedId;
		if (selected && this.findCampaign(selected)) {
			this.clearDetail();
			this.detailReload++;
		}
	}

	hydrateFiltersFromUrl() {
		this.filters.hydrate(readFamilyFeedbackListFilters(this.getUrl()));
	}

	queryListPage(shellReady: () => boolean) {
		return querySchoolFamilyFeedbackPage(this, shellReady);
	}

	async ensureDrawerSelection(campaignId: string, signal?: AbortSignal) {
		const current = this.service.current();
		await this.service.bootstrap();
		if (!current())
			return false;
		signal?.throwIfAborted();
		return ensureFamilyFeedbackDrawerSelection(this, campaignId, signal);
	}

	dispose() {
		this.service.dispose();
		this.history.clear();
		this.filters.dispose();
		this.clearDetail();
		this.clearOptions();
	}

	createCampaign(input: Parameters<CampaignService['create']>[1]) {
		return this.service.create(this, input);
	}

	updateCampaign(input: Parameters<CampaignService['update']>[1]) {
		return this.service.update(this, input);
	}

	saveThemeDraft(input: Parameters<CampaignService['saveTheme']>[1]) {
		return this.service.saveTheme(this, input);
	}

	scheduleCampaign(id: string, successMessage?: string) {
		return this.service.transition(this, 'schedule', id, successMessage);
	}

	openCampaign(id: string, successMessage?: string) {
		return this.service.transition(this, 'open', id, successMessage);
	}

	closeCampaign(id: string, successMessage?: string) {
		return this.service.transition(this, 'close', id, successMessage);
	}

	cancelCampaign(id: string, successMessage?: string) {
		return this.service.transition(this, 'cancel', id, successMessage);
	}

	publishCampaign(id: string, successMessage?: string) {
		return this.service.transition(this, 'publish', id, successMessage);
	}

	archiveCampaign(id: string, successMessage?: string) {
		return this.service.transition(this, 'archive', id, successMessage);
	}
}

export function setFamilyFeedbackPageState(state: FamilyFeedbackPageState) {
	setContext(FAMILY_FEEDBACK_PAGE_STATE_KEY, state);
}

export function getFamilyFeedbackPageState(): FamilyFeedbackPageState {
	return getContext<FamilyFeedbackPageState>(FAMILY_FEEDBACK_PAGE_STATE_KEY);
}
