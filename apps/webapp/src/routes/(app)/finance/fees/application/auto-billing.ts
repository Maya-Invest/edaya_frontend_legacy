export interface AutoBillingOptions {
	canConfigureAutomatic: boolean;
	gradeLevels: { id: string; label: string }[];
	placementStatuses: { id: string; label: string; isActive: boolean }[];
}
export interface AutoBillingRun {
	id: string;
	status: 'pending' | 'running' | 'completed' | 'failed';
	createdCount: number;
	skippedCount: number;
	failureCode?: string;
	createdAt: string;
	updatedAt: string;
}

export interface AutoBillingPort {
	identity: () => string;
	options: () => Promise<AutoBillingOptions>;
	runs: (feeId: string) => Promise<AutoBillingRun[]>;
	retry: (runId: string) => Promise<boolean>;
	invalidate: () => void;
	denied: (error: unknown) => boolean;
	schedule: (action: () => void, delay: number) => () => void;
}

export function progressChange(previous: string | undefined, rows: AutoBillingRun[]) {
	const fingerprint = JSON.stringify(rows.map(run => [run.id, run.status, run.createdCount]));
	return {
		fingerprint,
		changed: fingerprint !== previous && (previous !== undefined || rows.some(run => run.createdCount > 0)),
	};
}
