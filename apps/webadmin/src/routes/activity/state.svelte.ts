import type { Administration } from '$lib/composition/context';
import { createAdministrationList } from '$lib/state/administration.svelte';
import { activityFilters } from './filters';

export function createActivityState(dependencies: Pick<Administration, 'navigation' | 'adminSession' | 'operations'>) {
	const { operations: api } = dependencies;
	return createAdministrationList(dependencies, 'PLATFORM_AUDIT_READ', (input, params) => api.listActivity({ ...input, ...activityFilters(params) }));
}
