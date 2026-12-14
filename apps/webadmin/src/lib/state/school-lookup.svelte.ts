import type { Administration } from '$lib/composition/context';
import type { components } from '@maya-invest/edaya-api-client/schema';
import { errorMessage } from '$lib/application/errors';
import { t } from '$lib/ui.svelte';

export type School = components['schemas']['LookupSchoolsResponse']['items'][number];

export function createSchoolLookup(dependencies: Pick<Administration, 'directory' | 'schedule'>, selectedId: () => string) {
	const { directory: api } = dependencies;
	const lookup = $state({
		query: '',
		picked: undefined as School | undefined,
		open: false,
		items: [] as School[],
		offset: 0,
		total: 0,
		loading: false,
		error: '',
		retry: 0,
		limit: 15,
	});
	$effect(() => {
		const id = selectedId();
		void lookup.retry;
		if (!id || lookup.picked?.id === id)
			return;
		let current = true;
		void api.lookupSchools({ id, limit: 1, offset: 0 })
			.then((result) => {
				if (current) {
					lookup.picked = result.items[0];
					if (!lookup.picked)
						lookup.error = t('School unavailable', 'École indisponible');
				}
			})
			.catch((reason) => {
				if (current)
					lookup.error = errorMessage(reason);
			});
		return () => {
			current = false;
		};
	});
	$effect(() => {
		if (!lookup.open)
			return;
		const search = lookup.query.trim();
		const start = lookup.offset;
		void lookup.retry;
		let current = true;
		lookup.loading = true;
		lookup.error = '';

		lookup.items = [];
		const cancel = dependencies.schedule(
			async () => {
				try {
					const result = await api.lookupSchools({ search, offset: start, limit: lookup.limit });
					if (current) {
						lookup.items = result.items;
						lookup.total = result.total;
					}
				}
				catch (reason) {
					if (current)
						lookup.error = errorMessage(reason);
				}
				finally {
					if (current)
						lookup.loading = false;
				}
			},
			search ? 180 : 0,
		);
		return () => {
			current = false;
			cancel();
		};
	});
	return lookup;
}
