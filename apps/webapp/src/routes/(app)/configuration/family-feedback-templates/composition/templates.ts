import { archiveFamilyFeedbackTemplate, createFamilyFeedbackTemplate, listFamilyFeedbackTemplates, updateFamilyFeedbackTemplate } from '$lib/api/family-feedback-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { feedbackRoute } from '$lib/composition/family-feedback';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { queryClient } from '$lib/queries/client';
import { templateService } from '../application/templates';

export function createTemplates() {
	return {
		versions: new RouteVersionSnapshot(['familyFeedback']),
		...templateService({
			...feedbackRoute(),
			list: (includeArchived, signal) => listFamilyFeedbackTemplates(queryClient(), { includeArchived }, signal),
			create: input => createFamilyFeedbackTemplate(getBrowserSchoolClient(), input),
			update: input => updateFamilyFeedbackTemplate(getBrowserSchoolClient(), input),
			archive: id => archiveFamilyFeedbackTemplate(getBrowserSchoolClient(), id),
		}),
	};
}
