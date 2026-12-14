import type { OverviewPort } from '../lib/application/ports';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../tests/support/store';
import { createOverviewState } from './state.svelte';

test('overview requests only authorized resources and clears metrics on sign-out', async () => {
	const deps = await operator('PLATFORM_ANALYTICS_READ');
	const metrics = {
		asOf: '2026-09-17T12:00:00Z',
		timeZone: 'UTC' as const,
		coverageStart: null,
		humanActive7: 3,
		humanActive30: 7,
		machineRequests30: 2,
		schools: 5,
		invitationCohort: { from: '2026-09-01', to: '2026-09-17', issued: 4, converted: 1, onboardingCompleted: 1 },
	};
	const request = deferred<typeof metrics>();
	const overview = fakePort<OverviewPort>({ getMetrics: () => request.promise });
	const { state } = mountStore(() => createOverviewState({ ...deps, overview }));
	expect(state.loading).toBe(true);
	request.resolve(metrics);
	await settle();
	expect(state.metrics).toEqual(metrics);
	expect(state.current.data).toBeUndefined();
	await deps.adminSession.signOut();
	await settle();
	expect(state.metrics).toBeUndefined();
	expect(state.loading).toBe(false);
});
