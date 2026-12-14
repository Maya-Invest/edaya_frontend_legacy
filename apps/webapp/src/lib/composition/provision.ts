import { getBrowserSchoolClient } from '$lib/api/school-client';
import { createProvisionService } from '$lib/application/provision';
import { markProvisionAttemptCommitted, saveProvisionAttempt } from '$lib/onboarding/provision-attempt';

export const provision = createProvisionService({
	provision: input => getBrowserSchoolClient().onboarding.provision(input),
	submitted: saveProvisionAttempt,
	committed: markProvisionAttemptCommitted,
});
