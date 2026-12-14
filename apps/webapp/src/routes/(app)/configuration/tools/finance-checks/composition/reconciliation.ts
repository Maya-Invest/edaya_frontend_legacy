import type { ReconciliationPort } from '../application/reconciliation';
import { academicContext } from '$lib/academic/context.svelte';
import { loadFinanceReconciliation } from '$lib/api/finance-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';

export function composeReconciliation(): ReconciliationPort {
	const school = () => authSession.schoolId ?? academicContext.schools[0]?.id ?? '';
	return {
		identity: () => JSON.stringify([authSession.userId, school(), academicContext.yearId]),
		async read() {
			const schoolId = school();
			if (!schoolId)
				return null;
			return loadFinanceReconciliation(getBrowserSchoolClient(), {
				schoolId,
				academicYearId: academicContext.yearId || undefined,
			});
		},
	};
}
