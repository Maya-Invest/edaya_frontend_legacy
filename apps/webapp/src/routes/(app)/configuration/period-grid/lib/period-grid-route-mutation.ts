import type { getBrowserSchoolClient } from '$lib/api/school-client';
import { academicContext } from '$lib/academic/context.svelte';
import { runMutation } from '$lib/api/mutations/run-mutation';

export async function deletePeriodDefinitionMutation(
	currentClient: typeof getBrowserSchoolClient,
	periodDefinitionId: string,
	opts?: { successMessage?: string },
): Promise<boolean> {
	const client = currentClient();
	const result = await runMutation(
		() => client.entities.periodDefinitions.delete({ id: periodDefinitionId }),
		{
			versionKeys: ['periodDefinitions', 'planning'],
			successMessage: opts?.successMessage,
			onSuccess: () => {
				academicContext.removePeriodDefinition(periodDefinitionId);
			},
		},
	);
	return result !== null;
}
