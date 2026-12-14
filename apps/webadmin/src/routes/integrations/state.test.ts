import type { IntegrationsPort } from '../../lib/application/ports';
import { fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../../tests/support/store';
import { createIntegrationsState } from './state.svelte';

test('integration creation refreshes the list and drops the one-time value on sign-out', async () => {
	const deps = await operator('S2S_CLIENT_READ', 'S2S_CLIENT_MANAGE');
	let lists = 0;
	const integrations = fakePort<IntegrationsPort>({
		listIntegrations: async () => {
			lists++;
			return { items: [], offset: 0 };
		},
		permissionCatalog: async () => ({ items: [] }),
		createIntegration: async ({ clientId, schoolId, accessClass, actionScopes }) => ({
			id: 'integration',
			clientId,
			schoolId,
			accessClass,
			actionScopes,
			revision: 1,
			keyPrefix: 'test',
			createdBySubjectId: 'actor',
			createdAt: '2026-09-17T12:00:00Z',
			requestCount: 0,
			failureCount: 0,
			isActive: true,
			sparkManaged: false,
			apiKey: 'sample',
		}),
	});
	const { state } = mountStore(() => createIntegrationsState({ ...deps, integrations }));
	state.edit('create');
	state.draft.schoolId = 'school';
	state.draft.clientId = 'client';
	await state.save();
	await settle();
	expect(state.secret).toBe('sample');
	expect(state.editing).toBe('');
	expect(lists).toBe(2);
	await deps.adminSession.signOut();
	await settle();
	expect(state.secret).toBe('');
	expect(state.list.allowed).toBe(false);
});
