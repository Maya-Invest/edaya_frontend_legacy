import type { DirectoryPort } from '../application/ports';
import { fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, schedule, settle } from '../../../tests/support/store';
import { createSchoolLookup } from './school-lookup.svelte';

test('a selected school is restored after a transient lookup failure', async () => {
	const school = { id: 'school', name: 'School', shortName: 'S', city: null, country: null };
	const requests: Parameters<DirectoryPort['lookupSchools']>[0][] = [];
	const directory = fakePort<DirectoryPort>({
		lookupSchools: async (query) => {
			requests.push(query);
			if (requests.length === 1)
				throw Object.assign(new Error('Offline'), { body: { code: 'offline' } });
			return { items: [school], total: 1, offset: 0 };
		},
	});
	const { state } = mountStore(() => createSchoolLookup({ directory, schedule }, () => school.id));
	await settle();
	expect(state.error).toBe('offline');
	state.retry++;
	await settle();
	expect(requests).toEqual(Array.from({ length: 2 }, () => ({ id: school.id, offset: 0, limit: 1 })));
	expect(state.picked).toEqual(school);
});
