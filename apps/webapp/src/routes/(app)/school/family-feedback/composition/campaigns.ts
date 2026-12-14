import { academicContext } from '$lib/academic/context.svelte';
import {
	createFamilyFeedbackCampaign,
	getFamilyFeedbackAggregateReview,
	getFamilyFeedbackCampaign,
	listFamilyFeedbackComments,
	loadFeedbackOptions,
	previewFamilyFeedbackAudience,
	runFamilyFeedbackCampaignCommand,
	saveFamilyFeedbackThemeDraft,
	updateFamilyFeedbackCampaign,
} from '$lib/api/family-feedback-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { feedbackRoute } from '$lib/composition/family-feedback';
import { FAMILY_FEEDBACK_MODERATE_PERMISSION } from '$lib/family-feedback/permissions';
import { t } from '$lib/i18n';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { hasPermission } from '$lib/permissions';
import { queryClient } from '$lib/queries/client';
import { toast } from '$lib/toast.svelte';
import { get } from 'svelte/store';
import { campaignService } from '../application/campaigns';

export function createCampaigns() {
	return {
		versions: new RouteVersionSnapshot(['familyFeedback', 'teachers', 'staff', 'subjects']),
		...campaignService({
			...feedbackRoute(),
			context: () => ({ academicYearId: academicContext.yearId || academicContext.years[0]?.id, lang: academicContext.uiLang }),
			async bootstrap() {
				const { bootstrapAppShell } = await import('$lib/auth/bootstrap-app');
				await bootstrapAppShell();
			},
			canModerate: () => hasPermission(FAMILY_FEEDBACK_MODERATE_PERMISSION),
			now: Date.now,
			error: key => toast.error(get(t)(key)),
			translate: key => get(t)(key),
			list: (input, signal) => queryClient().queries.getStaffFeedbackHistory(input, { signal }),
			exportRows: async input => (await queryClient().queries.getStaffFeedbackHistoryExport(input)).items,
			read: (id, signal) => getFamilyFeedbackCampaign(queryClient(), id, signal),
			options: (input, signal) => loadFeedbackOptions(queryClient(), input, signal),
			comments: (input, signal) => listFamilyFeedbackComments(queryClient(), input, signal),
			results: (input, signal) => getFamilyFeedbackAggregateReview(queryClient(), input, signal),
			preview: (input, signal) => previewFamilyFeedbackAudience(getBrowserSchoolClient(), input, signal),
			create: input => createFamilyFeedbackCampaign(getBrowserSchoolClient(), input),
			saveTheme: input => saveFamilyFeedbackThemeDraft(getBrowserSchoolClient(), input),
			writer() {
				const client = getBrowserSchoolClient();
				return {
					read: id => getFamilyFeedbackCampaign(client, id),
					update: input => updateFamilyFeedbackCampaign(client, input),
					transition: (action, id) => runFamilyFeedbackCampaignCommand(client, `${action}FamilyFeedbackCampaign`, `${action}-family-feedback-campaign`, { id }),
				};
			},
		}),
	};
}
