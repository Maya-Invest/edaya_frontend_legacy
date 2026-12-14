import type { AutoBillingConfiguration, CatalogServiceCategory, OneTimeBillingTerms } from '$lib/api/finance-types';
import type { runMutation } from '$lib/api/mutations/run-mutation';

export interface ServiceCatalogPort {
	schoolId: () => string | null;
	yearId: () => string;
	currency: () => string | null | undefined;
	serviceId: () => string;
	requestId: () => string;
	error: (key: string) => void;
	runMutation: typeof runMutation;
	create: (input: { id: string; academicYearId: string; name: string; shortName?: string; description?: string; category: CatalogServiceCategory; autoBilling: AutoBillingConfiguration; defaultPrice: number; currency: string; billingTerms: OneTimeBillingTerms; status: 'draft' | 'active' }) => Promise<unknown>;
	update: (input: { requestId: string; id: string; name?: string; shortName?: string; description?: string | null; category?: CatalogServiceCategory; defaultPrice?: number; autoBilling?: AutoBillingConfiguration; billingTerms?: OneTimeBillingTerms }) => Promise<unknown>;
}

export function createServiceCatalog(ports: ServiceCatalogPort) {
	async function createCatalogServiceMutation(input: {
		name: string;
		shortName?: string;
		description?: string | null;
		category: CatalogServiceCategory;
		amount: number;
		currency?: string;
		autoBilling?: AutoBillingConfiguration;
		billingTerms?: OneTimeBillingTerms;
		status?: 'draft' | 'active';
		successMessage?: string;
	}): Promise<string | null> {
		const schoolId = ports.schoolId();
		const academicYearId = ports.yearId();
		if (!schoolId || !academicYearId) {
			ports.error('fee.noContext');
			return null;
		}

		const currency = ports.currency();
		if (!currency) {
			ports.error('finance.currencyRequired');
			return null;
		}
		const id = ports.serviceId();
		const result = await ports.runMutation(() => ports.create({
			id,
			academicYearId,
			name: input.name.trim(),
			shortName: input.shortName,
			description: input.description ?? undefined,
			category: input.category,
			autoBilling: input.autoBilling ?? { mode: 'off' },
			defaultPrice: input.amount,
			currency: input.currency?.trim() || currency,
			billingTerms: input.billingTerms ?? { kind: 'one_time', installments: [] },
			status: input.status ?? 'active',
		}), {
			successMessage: input.successMessage,
			versionKeys: ['fees', 'billing', 'payments'],
		});
		return result ? id : null;
	}

	async function updateCatalogServiceMutation(input: {
		id: string;
		name?: string;
		shortName?: string;
		description?: string | null;
		category?: CatalogServiceCategory;
		amount?: number;
		autoBilling?: AutoBillingConfiguration;
		billingTerms?: OneTimeBillingTerms;
		successMessage?: string;
	}): Promise<boolean> {
		const result = await ports.runMutation(() => ports.update({
			requestId: ports.requestId(),
			id: input.id,
			name: input.name?.trim(),
			shortName: input.shortName,
			description: input.description,
			category: input.category,
			defaultPrice: input.amount,
			autoBilling: input.autoBilling,
			billingTerms: input.billingTerms,
		}), {
			successMessage: input.successMessage,
			versionKeys: ['fees', 'billing', 'payments'],
		});
		return result !== null;
	}

	return { createCatalogServiceMutation, updateCatalogServiceMutation };
}
