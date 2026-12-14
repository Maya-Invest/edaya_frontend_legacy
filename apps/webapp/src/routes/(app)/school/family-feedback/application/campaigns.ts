import type {
	FamilyFeedbackAggregate,
	FamilyFeedbackAudiencePreview,
	FamilyFeedbackCampaign,
	FamilyFeedbackCampaignDetail,
	FamilyFeedbackComment,
	FamilyFeedbackTarget,
	StaffFeedbackOptions,
} from '$lib/api/family-feedback-types';
import type { components } from '$lib/api/schema';
import type { FeedbackRoutePort } from '$lib/application/family-feedback';
import { feedbackSession } from '$lib/application/family-feedback';
import { familyFeedbackActionBlocker } from '../lib/family-feedback-actions';

type Schema = components['schemas'];
export type HistoryPage = Schema['StaffFeedbackHistoryResponse'];
export interface HistoryPort {
	list: (query: Schema['StaffFeedbackHistoryQuery'], signal?: AbortSignal) => Promise<HistoryPage>;
	exportRows: (query: Schema['StaffFeedbackHistoryExportQuery']) => Promise<HistoryPage['items']>;
}
export type Transition = 'schedule' | 'open' | 'close' | 'cancel' | 'publish' | 'archive';
interface Audience {
	campaignId?: string;
	academicYearId?: string;
	academicPeriodId?: string;
	templateId?: string;
	classGroupIds?: string[];
}
interface Draft {
	title: string;
	templateId: string;
	classGroupIds: string[];
	academicPeriodId?: string;
	opensAt?: string | null;
	closesAt?: string | null;
}
type Edit = Partial<Omit<Draft, 'academicPeriodId'>> & { id: string; academicPeriodId?: string | null };
interface Theme { campaignId: string; targetId: string; themeDraft: string }
interface Notice { successMessage?: string }
interface Changes {
	readonly selectedId?: string;
	findCampaign: (id: string) => FamilyFeedbackCampaignDetail | undefined;
	patchCampaign: (id: string, campaign: FamilyFeedbackCampaign) => void;
	appendCampaign: (campaign: FamilyFeedbackCampaignDetail) => void;
	patchTarget: (id: string, target: FamilyFeedbackTarget) => void;
	refreshSlice: () => Promise<void>;
}

// Capture a single school client for a mutation and the authoritative follow-up read.
export interface CampaignWriter {
	update: (input: Edit) => Promise<FamilyFeedbackCampaign>;
	transition: (action: Transition, id: string) => Promise<FamilyFeedbackCampaign>;
	read: (id: string) => Promise<FamilyFeedbackCampaignDetail | null>;
}

export interface CampaignPort extends FeedbackRoutePort, HistoryPort {
	context: () => { academicYearId?: string; lang: 'fr' | 'en' };
	bootstrap: () => Promise<void>;
	now: () => number;
	error: (key: string) => void;
	translate: (key: string) => string;
	canModerate: () => boolean;
	read: (id: string, signal?: AbortSignal) => Promise<FamilyFeedbackCampaignDetail | null>;
	options: (input: { academicYearId: string; q?: string }, signal: AbortSignal) => Promise<StaffFeedbackOptions>;
	comments: (input: { campaignId: string; targetId: string }, signal?: AbortSignal) => Promise<FamilyFeedbackComment[]>;
	results: (input: { campaignId: string }, signal?: AbortSignal) => Promise<FamilyFeedbackAggregate>;
	preview: (input: Audience, signal?: AbortSignal) => Promise<FamilyFeedbackAudiencePreview>;
	create: (input: Draft & { academicYearId: string }) => Promise<FamilyFeedbackCampaign>;
	saveTheme: (input: Theme) => Promise<FamilyFeedbackTarget>;
	writer: () => CampaignWriter;
}

export function campaignService(port: CampaignPort) {
	const session = feedbackSession(port);
	async function save(state: Changes, id: string, request: (writer: CampaignWriter) => Promise<FamilyFeedbackCampaign>, successMessage?: string, action?: Transition) {
		const current = session.current();
		const writer = port.writer();
		async function refresh() {
			if (!current() || state.selectedId !== id)
				return;
			const detail = await writer.read(id);
			if (detail && current() && state.selectedId === id)
				state.appendCampaign(detail);
		}
		const result = await port.commit({
			current,
			request: () => {
				const campaign = state.findCampaign(id);
				const blocker = action && campaign && familyFeedbackActionBlocker(campaign, action, port.now());
				if (blocker)
					throw new Error(port.translate(blocker));
				return request(writer);
			},
			onConflict: action ? refresh : undefined,
			successMessage,
			onSuccess: async (campaign) => {
				state.patchCampaign(campaign.id, campaign);
				await refresh().catch(() => {});
			},
		});
		return Boolean(result);
	}

	return {
		...session,
		context: () => port.context(),
		bootstrap: () => port.bootstrap(),
		list: (...args: Parameters<HistoryPort['list']>) => port.list(...args),
		exportRows: (query: Schema['StaffFeedbackHistoryExportQuery']) => port.exportRows(query),
		read: (id: string, signal?: AbortSignal) => port.read(id, signal),
		canModerate: () => port.canModerate(),
		comments: (campaignId: string, targetId: string, signal?: AbortSignal) => port.comments({ campaignId, targetId }, signal),
		results: (campaignId: string, signal?: AbortSignal) => port.results({ campaignId }, signal),
		options(signal: AbortSignal, q?: string): Promise<StaffFeedbackOptions> {
			const { academicYearId } = port.context();
			return academicYearId ? port.options({ academicYearId, q }, signal) : Promise.resolve({ templates: [], classGroups: [] });
		},
		async preview(input: Audience, signal?: AbortSignal) {
			const academicYearId = input.academicYearId || port.context().academicYearId;
			if (!input.campaignId && !academicYearId)
				return null;
			const current = session.current();
			try {
				const response = await port.preview({
					...input,
					academicYearId: input.campaignId ? input.academicYearId : academicYearId,
					academicPeriodId: input.academicPeriodId || undefined,
					templateId: input.templateId || undefined,
				}, signal);
				return current() && !signal?.aborted ? response : null;
			}
			catch {
				return null;
			}
		},
		async create(state: Changes, { successMessage, ...draft }: Draft & Notice) {
			const { academicYearId } = port.context();
			if (!academicYearId) {
				port.error('dataState.errorDescription');
				return null;
			}
			const result = await port.commit({
				current: session.current(),
				request: () => port.create({ ...draft, academicYearId, academicPeriodId: draft.academicPeriodId || undefined }),
				successMessage,
				onSuccess: () => { void state.refreshSlice().catch(() => {}); },
			});
			return result?.id ?? null;
		},
		update(state: Changes, { successMessage, ...input }: Edit & Notice) {
			return save(state, input.id, writer => writer.update(input), successMessage);
		},
		transition(state: Changes, action: Transition, id: string, successMessage?: string) {
			return save(state, id, writer => writer.transition(action, id), successMessage, action);
		},
		async saveTheme(state: Changes, { successMessage, ...theme }: Theme & Notice) {
			const result = await port.commit({
				current: session.current(),
				request: () => port.saveTheme(theme),
				successMessage,
				onSuccess: target => state.patchTarget(theme.campaignId, target),
			});
			return Boolean(result);
		},
	};
}
export type CampaignService = ReturnType<typeof campaignService>;
