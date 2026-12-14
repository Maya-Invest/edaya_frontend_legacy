import type { PeriodGridPort } from '../application/period-grid';
import { savePeriodDefinitionMutation, savePeriodDefinitionsBatchMutation } from '$lib/api/mutations/period-definition.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { appGoto } from '$lib/navigation/app-navigation';
import { loadPeriodGridSlice } from '../lib/period-grid-queries';
import { deletePeriodDefinitionMutation } from '../lib/period-grid-route-mutation';

export function composePeriodGrid(): PeriodGridPort {
	return {
		navigate: appGoto,
		savePeriodDefinitionMutation,
		savePeriodDefinitionsBatchMutation,
		loadPeriodGridSlice,
		deletePeriodDefinitionMutation: (...args) => deletePeriodDefinitionMutation(getBrowserSchoolClient, ...args),
	};
}
