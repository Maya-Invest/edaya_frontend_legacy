import type { OperationsPort } from '../../lib/application/ports';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../../tests/support/store';
import { route } from '../../../tests/support/sveltekit-mocks';
import { createActivityState } from './state.svelte';

type Page = Awaited<ReturnType<OperationsPort['listActivity']>>;
const event = {
	id: 'event',
	actorId: 'actor',
	schoolId: null,
	action: 'issue',
	resourceType: 'invitation',
	resourceId: 'record',
	reason: null,
	outcome: 'succeeded',
	createdAt: '2026-09-17T12:00:00Z',
};

test('activity filters survive detail navigation without reloading and pagination ignores stale data', async () => {
	const first = deferred<Page>();
	const calls: Parameters<OperationsPort['listActivity']>[0][] = [];
	const operations = fakePort<OperationsPort>({
		listActivity: async (input) => {
			calls.push(input);
			return input.offset ? { items: [event] } : first.promise;
		},
	});
	route.href = 'http://localhost/activity?actorId=actor&outcome=succeeded';
	const deps = await operator('PLATFORM_AUDIT_READ');
	const { state } = mountStore(() => createActivityState({ ...deps, operations }));
	expect(state.loading).toBe(true);
	state.paginate(1);
	await settle();
	expect(calls).toEqual([0, 25].map(offset => ({ actorId: 'actor', outcome: 'succeeded', offset, limit: 25 })));
	first.resolve({ items: [] });
	await settle();
	state.select(event.id);
	await settle();
	expect(state.selected).toEqual(event);
	expect(state.loading).toBe(false);
	expect(calls).toHaveLength(2);
	await deps.adminSession.signOut();
	await settle();
	expect(state.allowed).toBe(false);
	expect(state.rows).toEqual([]);
	expect(state.selected).toBeUndefined();
});

test('activity handles a failed fetch, retries and ignores completion after teardown', async () => {
	const retry = deferred<Page>();
	let count = 0;
	const operations = fakePort<OperationsPort>({
		listActivity: async () => {
			if (++count === 1)
				throw new Error('private');
			return retry.promise;
		},
	});
	const deps = await operator('PLATFORM_AUDIT_READ');
	const { state, dispose } = mountStore(() => createActivityState({ ...deps, operations }));
	await settle();
	expect(state.error).toBe('Request failed / Échec de la demande');
	state.refresh();
	await settle();
	expect(state.error).toBe('');
	expect(count).toBe(2);
	dispose();
	retry.resolve({ items: [event] });
	await settle();
	expect(state.rows).toEqual([]);
});
