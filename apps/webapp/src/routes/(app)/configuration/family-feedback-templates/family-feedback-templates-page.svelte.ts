import type { FamilyFeedbackQuestion, FamilyFeedbackTemplate } from '$lib/api/family-feedback-types';
import type { FamilyFeedbackTemplatesListFilters } from '$lib/list/list-url-filters';
import type { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import type { TemplateService } from './application/templates';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import {
	readFamilyFeedbackTemplatesListFilters,
	writeFamilyFeedbackTemplatesListFilters,
} from '$lib/list/list-url-filters';
import { getContext, setContext } from 'svelte';
import { queryFamilyFeedbackTemplatesPage } from './lib/family-feedback-templates-queries';

const FAMILY_FEEDBACK_TEMPLATES_PAGE_STATE_KEY = Symbol('family-feedback-templates-page-state');

export class FamilyFeedbackTemplatesPageState {
	private rows = $state<FamilyFeedbackTemplate[]>([]);
	private loadedScope = $state<string>();

	get templates() {
		return this.loadedScope === this.scope ? this.rows : [];
	}

	private set templates(items: FamilyFeedbackTemplate[]) {
		this.loadedScope = this.scope;
		this.rows = items;
	}

	includeArchived = $state(false);
	reloading = $state(false);
	denied = $state(false);
	error = $state(false);

	readonly filters: ListFiltersState<FamilyFeedbackTemplatesListFilters>;

	private readonly versions: Pick<RouteVersionSnapshot, 'hasLoaded' | 'markLoaded' | 'isStale'>;

	constructor(
		private readonly getUrl: () => URL,
		private readonly service: TemplateService & { versions: FamilyFeedbackTemplatesPageState['versions'] },
	) {
		this.versions = service.versions;
		this.filters = new ListFiltersState(
			{
				getUrl,
				write: writeFamilyFeedbackTemplatesListFilters,
				goto: service.navigate,
				manualDisposal: true,
			},
			() => readFamilyFeedbackTemplatesListFilters(getUrl()),
		);
	}

	private request = 0;

	dispose() {
		this.service.dispose();
		this.filters.dispose();
		this.request++;
		this.templates = [];
		this.reloading = false;
	}

	get scope() {
		return this.service.scope();
	}

	applyTemplates(items: FamilyFeedbackTemplate[]) {
		this.templates = items;
		this.denied = false;
		this.error = false;
		this.versions.markLoaded();
	}

	templateFor(id: string): FamilyFeedbackTemplate | undefined {
		return this.templates.find(item => item.id === id);
	}

	upsertTemplate(template: FamilyFeedbackTemplate) {
		const next = this.templates.map(existing =>
			template.isDefault && existing.id !== template.id
				? { ...existing, isDefault: false }
				: existing,
		);
		const index = next.findIndex(existing => existing.id === template.id);
		if (index >= 0) {
			next[index] = template;
		}
		else {
			next.unshift(template);
		}
		this.templates = this.includeArchived
			? next
			: next.filter(item => !item.archivedAt);
	}

	async loadTemplates(includeArchived = this.includeArchived, signal?: AbortSignal): Promise<FamilyFeedbackTemplate[]> {
		const request = ++this.request;
		const current = this.service.current();
		this.includeArchived = includeArchived;
		this.reloading = true;
		this.error = false;
		try {
			const items = await this.service.list(includeArchived, signal);
			if (signal?.aborted || request !== this.request || !current()) {
				return this.templates;
			}
			this.applyTemplates(items);
			return items;
		}
		catch (err) {
			if (signal?.aborted || request !== this.request || !current()) {
				return this.templates;
			}
			if (this.service.denied(err)) {
				this.templates = [];
				this.denied = true;
				throw err;
			}
			this.error = true;
			throw err;
		}
		finally {
			if (request === this.request) {
				this.reloading = false;
			}
		}
	}

	async refreshSlice(signal?: AbortSignal) {
		try {
			await this.loadTemplates(this.includeArchived, signal);
		}
		catch {
			// Retain current templates if background reload fails.
		}
	}

	async invalidateIfStale() {
		if (!this.versions.hasLoaded() || !this.versions.isStale()) {
			return;
		}
		await this.refreshSlice();
	}

	queryListPage() {
		return queryFamilyFeedbackTemplatesPage(this);
	}

	createTemplate(input: {
		title: string;
		description?: string;
		questions: FamilyFeedbackQuestion[];
		allowComment: boolean;
		isDefault: boolean;
		successMessage?: string;
	}) {
		return this.service.create(this, input);
	}

	updateTemplate(input: {
		id: string;
		title: string;
		description: string | null;
		questions: FamilyFeedbackQuestion[];
		allowComment: boolean;
		isDefault: boolean;
		successMessage?: string;
	}) {
		return this.service.update(this, input);
	}

	archiveTemplate(id: string, successMessage?: string) {
		return this.service.archive(this, id, successMessage);
	}
}

export function setFamilyFeedbackTemplatesPageState(state: FamilyFeedbackTemplatesPageState) {
	setContext(FAMILY_FEEDBACK_TEMPLATES_PAGE_STATE_KEY, state);
}

export function getFamilyFeedbackTemplatesPageState(): FamilyFeedbackTemplatesPageState {
	return getContext<FamilyFeedbackTemplatesPageState>(FAMILY_FEEDBACK_TEMPLATES_PAGE_STATE_KEY);
}
