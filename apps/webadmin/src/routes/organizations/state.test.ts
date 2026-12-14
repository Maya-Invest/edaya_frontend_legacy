import type { DirectoryPort } from '../../lib/application/ports';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator } from '../../../tests/support/store';
import { createOrganizationsState } from './state.svelte';

test('organization drafts are isolated and a pending save cannot refresh a disposed route', async () => {
	const saved = deferred<Awaited<ReturnType<DirectoryPort['saveOrganization']>>>();
	const calls: Parameters<DirectoryPort['saveOrganization']>[0][] = [];
	const directory = fakePort<DirectoryPort>({
		saveOrganization: async (change) => {
			calls.push(change);
			return saved.promise;
		},
	});
	const deps = await operator('PLATFORM_ORGANIZATION_MANAGE');
	let refreshes = 0;
	const create = () => createOrganizationsState({ ...deps, directory }, () => ++refreshes);
	const { state, dispose } = mountStore(create);
	const other = mountStore(create).state;
	state.edit();
	state.draft.name = 'District';
	expect(other.editing).toBe(false);
	expect(other.draft.name).toBe('');
	const pending = state.save();
	state.close();
	expect(state.editing).toBe(true);
	const item = calls[0]!;
	expect(item.organization).toEqual({ name: 'District', archived: false, email: null, phone: null, address: null });
	dispose();
	saved.resolve({ ...item.organization, id: item.id, revision: 1, createdAt: '2026-09-17T12:00:00Z' });
	await pending;
	expect(refreshes).toBe(0);
	expect(state.mutation.succeeded).toBe(false);
});
