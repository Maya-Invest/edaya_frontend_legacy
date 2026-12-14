import type { AutoBillingOptions, AutoBillingPort, AutoBillingRun } from '../application/auto-billing';
import { financeCommand } from '$lib/api/finance-client';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { entityVersions } from '$lib/entity-versions.svelte';
import { ApiError } from '@maya-invest/edaya-api-client';

export const autoBilling: AutoBillingPort = {
	identity: () => JSON.stringify([schoolScopeIdentity(), authSession.sessionKind]),
	options: () => financeCommand<AutoBillingOptions>(getBrowserSchoolClient(), 'getAutoBillingOptions', 'get-auto-billing-options', {}),
	async runs(catalogServiceId) {
		const result = await financeCommand<{ runs: AutoBillingRun[] }>(getBrowserSchoolClient(), 'getFeeAutoBilling', 'get-fee-auto-billing', { catalogServiceId });
		return result.runs;
	},
	async retry(runId) {
		const { runMutation } = await import('$lib/api/mutations/run-mutation');
		return Boolean(await runMutation(() => financeCommand(getBrowserSchoolClient(), 'retryAutoBilling', 'retry-auto-billing', { runId, requestId: crypto.randomUUID() }), { versionKeys: ['fees', 'billing', 'payments'] }));
	},
	invalidate() {
		for (const key of ['fees', 'billing', 'payments'] as const)
			entityVersions.bump(key);
	},
	denied: error => error instanceof ApiError && error.status === 403,
	schedule(action, delay) {
		const timer = setTimeout(action, delay);
		return () => clearTimeout(timer);
	},
};
