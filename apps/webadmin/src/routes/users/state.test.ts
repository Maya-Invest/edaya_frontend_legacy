import type { OperatorsPort } from '../../lib/application/ports';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../../tests/support/store';
import { createUsersState } from './state.svelte';

test('operators ignore a late directory response after session loss', async () => {
	const deps = await operator('PLATFORM_USER_READ');
	const request = deferred<Awaited<ReturnType<OperatorsPort['list']>>>();
	const operators = fakePort<OperatorsPort>({ list: () => request.promise });
	const { state } = mountStore(() => createUsersState({ ...deps, operators }));
	expect(state.loading).toBe(true);
	await deps.adminSession.signOut();
	await settle();
	request.resolve([{
		id: 'other',
		revision: 4,
		subjectId: 'subject',
		email: 'other@example.test',
		isActive: true,
		permissions: ['PLATFORM_AUDIT_READ'],
		createdBySubjectId: 'actor',
		createdAt: '2026-09-17T12:00:00Z',
		updatedAt: '2026-09-17T12:00:00Z',
	}]);
	await settle();
	expect(state.rows).toEqual([]);
	expect(state.loading).toBe(false);
	expect(state.error).toBe('');
});
