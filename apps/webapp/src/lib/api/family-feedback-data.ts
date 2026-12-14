import type { getBrowserSchoolClient } from '$lib/api/school-client';
import type {
	FamilyFeedbackAggregate,
	FamilyFeedbackAudiencePreview,
	FamilyFeedbackCampaign,
	FamilyFeedbackCampaignDetail,
	FamilyFeedbackCampaignStatus,
	FamilyFeedbackComment,
	FamilyFeedbackQuestion,
	FamilyFeedbackTarget,
	FamilyFeedbackTemplate,
	StaffFeedbackOptions,
	StaffFeedbackTeacherTarget,
} from './family-feedback-types';
import { academicContext } from '$lib/academic/context.svelte';
import { familyFeedbackCommand, familyFeedbackQuery, familyFeedbackRequestId } from '$lib/adapters/family-feedback-client';
import {
	mapFamilyFeedbackCampaign,
	mapFamilyFeedbackCampaignDetail,
	mapFamilyFeedbackTarget,
	mapFamilyFeedbackTemplate,
	mapStaffFeedbackTeacherTarget,
} from '$lib/api/family-feedback-types';

type SchoolClient = ReturnType<typeof getBrowserSchoolClient>;

function asRecordList(value: unknown): Record<string, unknown>[] {
	if (Array.isArray(value)) {
		return value.filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object');
	}
	if (value && typeof value === 'object' && Array.isArray((value as { items?: unknown }).items)) {
		return asRecordList((value as { items: unknown }).items);
	}
	return [];
}

export async function listFamilyFeedbackTemplates(
	client: SchoolClient,
	input: { includeArchived?: boolean } = {},
	signal?: AbortSignal,
): Promise<FamilyFeedbackTemplate[]> {
	const result = await familyFeedbackQuery<unknown>(
		client,
		'listFamilyFeedbackTemplates',
		'list-family-feedback-templates',
		input,
		signal,
	);
	return asRecordList(result).map(mapFamilyFeedbackTemplate).filter(template => template.id.length > 0);
}

export async function getFamilyFeedbackTemplate(
	client: SchoolClient,
	id: string,
	signal?: AbortSignal,
): Promise<FamilyFeedbackTemplate> {
	const result = await familyFeedbackQuery<Record<string, unknown>>(
		client,
		'getFamilyFeedbackTemplate',
		'get-family-feedback-template',
		{ id },
		signal,
	);
	return mapFamilyFeedbackTemplate(result);
}

export async function createFamilyFeedbackTemplate(
	client: SchoolClient,
	input: {
		id?: string;
		title: string;
		description?: string;
		questions: FamilyFeedbackQuestion[];
		allowComment?: boolean;
		isDefault?: boolean;
	},
): Promise<FamilyFeedbackTemplate> {
	const result = await familyFeedbackCommand<Record<string, unknown>>(
		client,
		'createFamilyFeedbackTemplate',
		'create-family-feedback-template',
		{
			requestId: familyFeedbackRequestId(),
			id: input.id ?? crypto.randomUUID(),
			title: input.title,
			description: input.description,
			questions: input.questions,
			allowComment: input.allowComment,
			isDefault: input.isDefault,
		},
	);
	return mapFamilyFeedbackTemplate(result);
}

export async function updateFamilyFeedbackTemplate(
	client: SchoolClient,
	input: {
		id: string;
		title?: string;
		description?: string | null;
		questions?: FamilyFeedbackQuestion[];
		allowComment?: boolean;
		isDefault?: boolean;
	},
): Promise<FamilyFeedbackTemplate> {
	const result = await familyFeedbackCommand<Record<string, unknown>>(
		client,
		'updateFamilyFeedbackTemplate',
		'update-family-feedback-template',
		{
			requestId: familyFeedbackRequestId(),
			...input,
		},
	);
	return mapFamilyFeedbackTemplate(result);
}

export async function archiveFamilyFeedbackTemplate(
	client: SchoolClient,
	id: string,
): Promise<FamilyFeedbackTemplate> {
	const result = await familyFeedbackCommand<Record<string, unknown>>(
		client,
		'archiveFamilyFeedbackTemplate',
		'archive-family-feedback-template',
		{
			requestId: familyFeedbackRequestId(),
			id,
		},
	);
	return mapFamilyFeedbackTemplate(result);
}

export async function listFamilyFeedbackCampaigns(
	client: SchoolClient,
	input: { academicYearId?: string; status?: FamilyFeedbackCampaignStatus; teacherId?: string } = {},
	signal?: AbortSignal,
): Promise<FamilyFeedbackCampaign[]> {
	const result = await familyFeedbackQuery<unknown>(
		client,
		'listFamilyFeedbackCampaigns',
		'list-family-feedback-campaigns',
		input,
		signal,
	);
	return asRecordList(result).map(mapFamilyFeedbackCampaign).filter(campaign => campaign.id.length > 0);
}

export async function getFamilyFeedbackCampaign(
	client: SchoolClient,
	id: string,
	signal?: AbortSignal,
): Promise<FamilyFeedbackCampaignDetail | null> {
	const result = await familyFeedbackQuery<Record<string, unknown> | null>(
		client,
		'getFamilyFeedbackCampaign',
		'get-family-feedback-campaign',
		{ id },
		signal,
	);
	if (!result || typeof result !== 'object' || !result.id) {
		return null;
	}
	return mapFamilyFeedbackCampaignDetail(result);
}

export async function loadStaffFeedbackCampaigns(
	client: SchoolClient,
	campaignId?: string,
	signal?: AbortSignal,
): Promise<FamilyFeedbackCampaign[]> {
	const academicYearId = academicContext.yearId || academicContext.years[0]?.id;
	const { items } = await client.queries.getStaffFeedbackCampaigns({ academicYearId, campaignId }, { signal });
	return items.map(row => mapFamilyFeedbackCampaign(row as unknown as Record<string, unknown>));
}

export async function loadFeedbackOptions(
	client: SchoolClient,
	input: { academicYearId: string; q?: string },
	signal?: AbortSignal,
): Promise<StaffFeedbackOptions> {
	const page = await client.queries.getStaffFeedbackOptions(input, { signal });
	return {
		templates: page.templates ?? [],
		classGroups: page.classGroups ?? [],
	};
}

export async function loadStaffFeedbackTeacherTargets(
	client: SchoolClient,
	input: { teacherId: string; academicYearId?: string },
	signal?: AbortSignal,
): Promise<StaffFeedbackTeacherTarget[]> {
	const { items } = await client.queries.getStaffFeedbackTeacherTargets(input, { signal });
	return items.map(row => mapStaffFeedbackTeacherTarget(row as unknown as Record<string, unknown>));
}

export async function previewFamilyFeedbackAudience(
	client: SchoolClient,
	input: {
		campaignId?: string;
		academicYearId?: string;
		academicPeriodId?: string;
		templateId?: string;
		classGroupIds?: string[];
	},
	signal?: AbortSignal,
): Promise<FamilyFeedbackAudiencePreview> {
	const result = await familyFeedbackQuery<Partial<FamilyFeedbackAudiencePreview>>(
		client,
		'previewFamilyFeedbackAudience',
		'preview-family-feedback-audience',
		input,
		signal,
	);
	return {
		campaignId: result.campaignId ?? '',
		classCount: result.classCount ?? 0,
		targetCount: result.targetCount ?? 0,
		eligibleStudentCount: result.eligibleStudentCount ?? 0,
		eligibleSlotCount: result.eligibleSlotCount ?? 0,
		completedSlotCount: result.completedSlotCount ?? 0,
		warnings: result.warnings ?? [],
		blockers: result.blockers ?? [],
	};
}

export async function listFamilyFeedbackComments(
	client: SchoolClient,
	input: { campaignId: string; targetId: string },
	signal?: AbortSignal,
): Promise<FamilyFeedbackComment[]> {
	const result = await familyFeedbackQuery<{ comments?: FamilyFeedbackComment[] }>(
		client,
		'listFamilyFeedbackComments',
		'list-family-feedback-comments',
		input,
		signal,
	);
	return result.comments ?? [];
}

export async function getFamilyFeedbackAggregateReview(
	client: SchoolClient,
	input: { campaignId: string; targetId?: string },
	signal?: AbortSignal,
): Promise<FamilyFeedbackAggregate> {
	const result = await familyFeedbackQuery<FamilyFeedbackAggregate>(
		client,
		'getFamilyFeedbackAggregateReview',
		'get-family-feedback-aggregate-review',
		input,
		signal,
	);
	return {
		campaignId: result.campaignId,
		status: result.status,
		allowComment: Boolean(result.allowComment),
		targets: result.targets ?? [],
	};
}

export async function createFamilyFeedbackCampaign(
	client: SchoolClient,
	input: {
		id?: string;
		title: string;
		academicYearId: string;
		academicPeriodId?: string;
		templateId: string;
		classGroupIds: string[];
		opensAt?: string | null;
		closesAt?: string | null;
	},
): Promise<FamilyFeedbackCampaign> {
	const result = await familyFeedbackCommand<Record<string, unknown>>(
		client,
		'createFamilyFeedbackCampaign',
		'create-family-feedback-campaign',
		{
			requestId: familyFeedbackRequestId(),
			id: input.id ?? crypto.randomUUID(),
			title: input.title,
			academicYearId: input.academicYearId,
			academicPeriodId: input.academicPeriodId,
			templateId: input.templateId,
			classGroupIds: input.classGroupIds,
			opensAt: input.opensAt,
			closesAt: input.closesAt,
		},
	);
	return mapFamilyFeedbackCampaign(result);
}

export async function updateFamilyFeedbackCampaign(
	client: SchoolClient,
	input: {
		id: string;
		title?: string;
		academicPeriodId?: string | null;
		templateId?: string;
		classGroupIds?: string[];
		opensAt?: string | null;
		closesAt?: string | null;
	},
): Promise<FamilyFeedbackCampaign> {
	const result = await familyFeedbackCommand<Record<string, unknown>>(
		client,
		'updateFamilyFeedbackCampaign',
		'update-family-feedback-campaign',
		{
			requestId: familyFeedbackRequestId(),
			...input,
		},
	);
	return mapFamilyFeedbackCampaign(result);
}

export async function saveFamilyFeedbackThemeDraft(
	client: SchoolClient,
	input: {
		campaignId: string;
		targetId: string;
		themeDraft: string;
	},
): Promise<FamilyFeedbackTarget> {
	const result = await familyFeedbackCommand<Record<string, unknown>>(
		client,
		'saveFamilyFeedbackThemeDraft',
		'save-family-feedback-theme-draft',
		{
			requestId: familyFeedbackRequestId(),
			campaignId: input.campaignId,
			targetId: input.targetId,
			themeDraft: input.themeDraft,
		},
	);
	return mapFamilyFeedbackTarget(result);
}

export async function runFamilyFeedbackCampaignCommand(
	client: SchoolClient,
	method: string,
	publicName: string,
	payload: Record<string, unknown>,
): Promise<FamilyFeedbackCampaign> {
	const result = await familyFeedbackCommand<Record<string, unknown>>(client, method, publicName, {
		requestId: familyFeedbackRequestId(),
		...payload,
	});
	return mapFamilyFeedbackCampaign(result);
}
