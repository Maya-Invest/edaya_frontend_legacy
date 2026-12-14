import type { AutoBillingOptions, AutoBillingPort, AutoBillingRun } from '../../../src/routes/(app)/finance/fees/application/auto-billing';
import { deferred } from '@edaya/web-testing';
import { expect, test } from 'bun:test';

const { FeeAutoBillingState } = await import('../../../src/routes/(app)/finance/fees/lib/auto-billing-state.svelte');
const options = { canConfigureAutomatic: true, gradeLevels: [], placementStatuses: [] };
const row: AutoBillingRun = { id: 'new-run', status: 'completed', createdCount: 1, skippedCount: 0, createdAt: '2026-01-01', updatedAt: '2026-01-01' };

function setup(overrides: Partial<AutoBillingPort> = {}) {
	const scheduled = new Set<() => void>();
	const invalidations: string[] = [];
	const state = new FeeAutoBillingState({
		identity: () => 'school',
		options: async () => options,
		runs: async () => [row],
		invalidate: () => { invalidations.push('finance'); },
		denied: error => error instanceof Error && error.message === 'denied',
		retry: async () => true,
		schedule(action, delay) {
			expect(delay).toBe(3000);
			scheduled.add(action);
			return () => scheduled.delete(action);
		},
		...overrides,
	});
	return { state, scheduled, invalidations };
}

test('fee navigation discards an old progress response and disconnect stops publication', async () => {
	const old = deferred<AutoBillingRun[]>();
	const { state, scheduled } = setup({ runs: feeId => feeId === 'old' ? old.promise : Promise.resolve([row]) });
	const stopOld = state.watch('old');
	const stop = state.watch('new');
	await Promise.resolve();
	expect(state.runs[0]?.id).toBe('new-run');
	old.resolve([]);
	await old.promise;
	stopOld();
	expect(state.runs[0]?.id).toBe('new-run');
	expect(state.status).toBe('ready');
	expect(scheduled.size).toBe(1);
	stop();
	expect(scheduled.size).toBe(0);
});

test('failed progress reads stay errors rather than appearing as zero completed charges', async () => {
	const { state, scheduled } = setup({ runs: async () => { throw new Error('unavailable'); } });
	const stop = state.watch('fee');
	await Promise.resolve();
	expect(state.status).toBe('error');
	expect(scheduled.size).toBe(1);
	stop();
});

test('first observed completion refreshes totals once, including work completed before the detail opens', async () => {
	const { state, invalidations } = setup();
	const stop = state.watch('fee');
	await Promise.resolve();
	expect(invalidations).toEqual(['finance']);
	stop();
	state.watch('fee');
	await Promise.resolve();
	expect(invalidations).toHaveLength(1);
	state.dispose();
});

test('switching the signed-in user discards pending option responses', async () => {
	let actor = 'first';
	const response = deferred<AutoBillingOptions>();
	const { state } = setup({ identity: () => actor, options: () => response.promise });
	const pending = state.loadOptions();
	actor = 'second';
	response.resolve(options);
	await pending;
	expect(state.options).toBeNull();
	state.dispose();
});

test('denied access stops polling and a disposed watch cannot update a retry', async () => {
	const retry = deferred<boolean>();
	const { state, scheduled } = setup({
		runs: async () => { throw new Error('denied'); },
		retry: () => retry.promise,
	});
	state.watch('fee');
	await Promise.resolve();
	expect(state.status).toBe('denied');
	expect(scheduled.size).toBe(0);
	const first = state.retry('run');
	expect(await state.retry('run')).toBeUndefined();
	state.dispose();
	retry.resolve(true);
	expect(await first).toBe(false);
	expect(state.runs).toEqual([]);
	expect(state.retrying).toBeNull();
});
