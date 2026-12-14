import type { FinanceReconciliation } from '$lib/api/finance-types';

export interface ReconciliationPort {
	identity: () => string;
	read: () => Promise<FinanceReconciliation | null>;
}
