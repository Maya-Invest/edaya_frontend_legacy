import type { Administration } from '../../lib/composition/context';
import { fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../../tests/support/store';
import { createLoginState } from './state.svelte';

test('login retry reloads terms and switches to the only available method', async () => {
	const deps = await operator();
	await deps.adminSession.signOut();
	let loads = 0;
	const authClient = fakePort<Administration['authClient']>({
		terms: async () => ({ data: { enforced: false, document: null }, error: null }),
		methods: async () => {
			if (++loads === 1)
				return { data: null, error: { message: 'offline' } };
			return { data: {
				teacherCodesAvailable: false,
				publicAccountRegistration: false,
				methods: [{ key: 'phone', kind: 'phone' }],
			}, error: null };
		},
	});
	const { state } = mountStore(() => createLoginState({ ...deps, authClient }));
	await settle();
	expect(state.loaded).toBe(false);
	expect(state.error).toBe('offline');
	state.retry();
	await settle();
	expect(state.loaded).toBe(true);
	expect(state.kind).toBe('phone');
	expect(state.error).toBe('');
});
