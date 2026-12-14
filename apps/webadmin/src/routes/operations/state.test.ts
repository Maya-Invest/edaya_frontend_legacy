import type { OperationsPort } from '../../lib/application/ports';
import { fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../../tests/support/store';
import { route } from '../../../tests/support/sveltekit-mocks';
import { createDiagnosticsState } from './diagnostics.svelte';
import { createOperationsState } from './state.svelte';

test('delivery pagination restores the previous cursor and keeps the school filter', async () => {
	route.href = 'http://localhost/operations?schoolId=one&offset=50&channel=email';
	const deps = await operator('PLATFORM_NOTIFICATION_LOG_READ');
	const calls: Parameters<OperationsPort['listNotificationDeliveries']>[0][] = [];
	const operations = fakePort<OperationsPort>({
		listNotificationDeliveries: async (input) => {
			calls.push(input);
			return { items: [], nextOffset: 83 };
		},
	});
	const { state } = mountStore(() => createOperationsState({ ...deps, operations }));
	await settle();
	state.navigate('offset', String(state.result!.nextOffset));
	await settle();
	expect(state.offset).toBe(83);
	state.navigate('offset', '0');
	await settle();
	expect(state.offset).toBe(50);
	expect(calls.map(x => x.offset)).toEqual([50, 83, 50]);
	expect(calls.every(x => x.channel === 'email' && x.schoolId === 'one')).toBe(true);
});

test('diagnostics discard the account and close a pending revocation on permission loss', async () => {
	const deps = await operator('PLATFORM_ACCOUNT_READ', 'PLATFORM_ACCOUNT_SESSIONS_REVOKE');
	const operations = fakePort<OperationsPort>({
		inspectAccount: async ({ email }) => ({
			subjectId: 'subject',
			email,
			status: 'active',
			identifiers: [],
			totpEnabled: true,
			activeSessions: 2,
			linkedSchoolIds: [],
		}),
	});
	const { state } = mountStore(() => createDiagnosticsState({ ...deps, operations }));
	state.email = 'operator@example.test';
	await state.inspect();
	state.revoke();
	expect(state.revoking).toBe(true);
	expect(state.account?.activeSessions).toBe(2);
	await deps.adminSession.signOut();
	await settle();
	expect(state.account).toBeUndefined();
	expect(state.email).toBe('');
	expect(state.revoking).toBe(false);
});
