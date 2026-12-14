import type { Administration } from '../../lib/composition/context';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../../tests/support/store';
import { createAccountState } from './state.svelte';

test('a late failed account lookup cannot replace the security status returned by a retry', async () => {
	const deps = await operator();
	const first = deferred<Awaited<ReturnType<Administration['authClient']['security']>>>();
	let reads = 0;
	const security = { totpEnabled: true, totpRequired: true };
	const authClient = fakePort<Administration['authClient']>({
		security: async () => ++reads === 1 ? first.promise : { data: security, error: null },
	});
	const { state } = mountStore(() => createAccountState({ ...deps, authClient }));
	state.retry();
	await settle();
	expect(state.security).toEqual(security);
	first.resolve({ data: null, error: { message: 'obsolete' } });
	await settle();
	expect(state.security).toEqual(security);
	expect(state.error).toBe('');
});
