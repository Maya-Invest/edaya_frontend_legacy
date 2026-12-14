import type { savePeriodDefinitionMutation, savePeriodDefinitionsBatchMutation } from '$lib/api/mutations/period-definition.mutations';
import type { BoundOperation } from '$lib/application/school-operations';
import type { loadPeriodGridSlice } from '../lib/period-grid-queries';
import type { deletePeriodDefinitionMutation } from '../lib/period-grid-route-mutation';

export interface PeriodGridPort {
	navigate: (href: string, options: { replaceState: boolean; keepFocus: boolean; noScroll: boolean }) => void;
	savePeriodDefinitionMutation: typeof savePeriodDefinitionMutation;
	savePeriodDefinitionsBatchMutation: typeof savePeriodDefinitionsBatchMutation;
	loadPeriodGridSlice: typeof loadPeriodGridSlice;
	deletePeriodDefinitionMutation: BoundOperation<typeof deletePeriodDefinitionMutation>;
}
