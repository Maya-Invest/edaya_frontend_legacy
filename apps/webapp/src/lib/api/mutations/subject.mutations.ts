import type { UpdateSubjectInput } from '$lib/subjects/update-subject';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { createSubjectCreation } from '$lib/application/subject-creation';
import { authSession } from '$lib/auth/session.svelte';
import { t } from '$lib/i18n';
import { toCanonicalCatalogText } from '$lib/i18n/catalog-label';
import { updateSubject } from '$lib/subjects/update-subject';
import { toast } from '$lib/toast.svelte';
import { get } from 'svelte/store';

export async function updateSubjectMutation(input: UpdateSubjectInput & { successMessage?: string }): Promise<boolean> {
	const client = getBrowserSchoolClient();
	const result = await runMutation(() => updateSubject(client, {
		...input,
		name: toCanonicalCatalogText(input.name),
	}), { successMessage: input.successMessage, versionKeys: ['subjects', 'planning', 'reportCards'] });
	return result !== null;
}

export const { createSubjectForClassMutation, createSubjectForGradeLevelMutation } = createSubjectCreation({
	schoolId: () => authSession.schoolId,
	now: () => Date.now(),
	error: key => toast.error(get(t)(key)),
	runMutation,
	classGroup: id => getBrowserSchoolClient().entities.classGroups.get(id),
	configureSubject: input => getBrowserSchoolClient().commands.configureSubject(input),
});
