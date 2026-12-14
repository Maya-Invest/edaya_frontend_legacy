import type { savePeriodDefinitionMutation, savePeriodDefinitionsBatchMutation } from '$lib/api/mutations/period-definition.mutations';
import type { loadPeriodGridSlice } from '../lib/period-grid-queries';
import type { deletePeriodDefinitionMutation } from '../lib/period-grid-route-mutation';

export interface PeriodGridPort {
	savePeriodDefinitionMutation: typeof savePeriodDefinitionMutation;
	savePeriodDefinitionsBatchMutation: typeof savePeriodDefinitionsBatchMutation;
	loadPeriodGridSlice: typeof loadPeriodGridSlice;
	deletePeriodDefinitionMutation: typeof deletePeriodDefinitionMutation;
}
