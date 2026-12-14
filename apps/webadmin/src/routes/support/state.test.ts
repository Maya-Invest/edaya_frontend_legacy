import type { SupportPort } from '../../lib/application/ports';
import { fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../../tests/support/store';
import { createSupportState } from './state.svelte';

test('a private reply is submitted with the open case revision and the next draft starts empty', async () => {
	const deps = await operator('PLATFORM_SUPPORT_READ', 'PLATFORM_SUPPORT_MANAGE');
	const replies: Parameters<SupportPort['replySupportCase']>[0][] = [];
	const item: Awaited<ReturnType<SupportPort['replySupportCase']>> = {
		id: 'case',
		schoolId: 'school',
		subject: 'Support',
		description: 'Details',
		assigneeId: null,
		priority: 'normal',
		status: 'open',
		createdBy: 'owner',
		replies: [],
		revision: 7,
		createdAt: '2026-09-17T12:00:00Z',
		updatedAt: '2026-09-17T12:00:00Z',
	};
	const support = fakePort<SupportPort>({
		listSupportCases: async () => ({ items: [item] }),
		listSupportGrants: async () => ({ items: [] }),
		replySupportCase: async (value) => {
			replies.push(value);
			return { ...item, revision: 8 };
		},
	});
	const { state } = mountStore(() => createSupportState({ ...deps, support }));
	await settle();
	state.edit('reply', state.cases.rows[0]);
	state.draft.internal = true;
	state.draft.text = 'Operator note';
	await state.save();
	expect(replies).toEqual([{
		id: item.id,
		revision: item.revision,
		internal: true,
		text: 'Operator note',
		requestId: expect.any(String),
	}]);
	expect(state.editing).toBe('');
	state.edit('reply', item);
	expect(state.draft.internal).toBe(false);
	expect(state.draft.text).toBe('');
});
