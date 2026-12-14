import type { Guardian } from '$lib/types/school';
import type { GuardianDirectory } from '../../src/routes/(app)/school/guardians/application/directory';
import type { GuardianPort } from '../../src/routes/(app)/school/guardians/application/guardians';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { createRelationshipService } from '$lib/application/guardian-links';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';

const { GuardiansPageState } = await import('../../src/routes/(app)/school/guardians/guardians-page.svelte');
const { GuardianPickerState } = await import('../../src/lib/smart-components/guardian-picker/guardian-picker-state.svelte');
const { GuardianRelationshipState, guardianRelationshipDraft } = await import('../../src/lib/smart-components/guardian-relationship/guardian-relationship-state.svelte');

const guardian = (id: string): Guardian => ({
	id, name: 'Mariam Diop', email: '', phone: '', studentIds: [], relation: 'Mother', preferredContact: 'phone', initials: 'MD',
});

function directory(overrides: Partial<GuardianDirectory> = {}, commands: Partial<GuardianPort> = {}) {
	const url = new URL('https://example.test/school/guardians?q=Diop');
	const effects: string[] = [];
	let school = 'one';
	const port = fakePort<GuardianDirectory>({
		directoryQueries: true, navigate: href => effects.push(href),
		scope: () => school, schoolId: () => school,
		commands: fakePort<GuardianPort>({
			schoolId: () => school, creation: () => ({ id: 'new', requestId: 'new' }), identity: () => ({}),
			mutate: options => executeMutation(options, { success: text => effects.push(text), error: text => effects.push(text), translate: key => key, bump: key => effects.push(key) }),
			...commands,
		}),
		...overrides,
	});
	const state = new GuardiansPageState(() => url, port);
	return { state, effects, switchSchool: () => { school = 'two'; } };
}

test('guardian creation can defer the invitation, roll back on failure and retry safely', async () => {
	const request = deferred<never>();
	const calls: unknown[] = [];
	const { state, effects } = directory({}, { register: async (input) => {
		calls.push(input);
		return calls.length === 1 ? request.promise : guardian(input.id!);
	} });
	const draft = { firstName: ' Mariam ', lastName: 'Diop', email: 'mariam@edaya.test', sendAccountInvitation: false, successMessage: 'Saved' };
	const first = state.createGuardian(draft);
	expect(state.visibleGuardians.map(item => item.name)).toEqual(['Mariam Diop']);
	request.reject(new Error('offline'));
	expect(await first).toBeNull();
	expect(state.totalGuardians).toBe(0);
	expect(state.visibleGuardians).toEqual([]);
	expect(await state.createGuardian(draft)).toBe('new');
	expect(calls[0]).toMatchObject({ firstName: 'Mariam', lastName: 'Diop', sendAccountInvitation: false, schoolId: 'one', email: draft.email });
	expect(calls[0]).toEqual(calls[1]);
	expect(effects).toEqual(['offline', 'guardians', 'Saved']);
	expect(state.totalGuardians).toBe(1);
	state.dispose();
});

test('directory deduplicates and discards a delayed result after a school switch', async () => {
	const pending = deferred<{ guardians: Guardian[]; students: []; total: number }>();
	const queries: unknown[] = [];
	const { state, switchSchool } = directory({ page: async (query) => {
		queries.push(query);
		if (queries.length === 3) return pending.promise;
		return { guardians: queries.length === 1 ? [guardian('a')] : [guardian('a'), guardian('b')], students: [], total: 2 };
	} });
	await state.loadFirstPage();
	await state.loadMore();
	expect(state.visibleGuardians.map(item => item.id)).toEqual(['a', 'b']);
	expect(queries[1]).toMatchObject({ q: 'Diop', offset: 1 });
	const slow = state.refreshList();
	switchSchool();
	pending.resolve({ guardians: [guardian('late')], students: [], total: 1 });
	await slow;
	expect(state.findGuardian('late')).toBeUndefined();
	state.dispose();
});

test('the alternate roster path is injectable and teardown aborts its in-flight read', async () => {
	let signal: AbortSignal | undefined;
	const pending = deferred<{ guardians: Guardian[]; students: []; totalGuardians: number }>();
	const { state } = directory({ directoryQueries: false, legacyPage: async (value) => { signal = value; return pending.promise; } });
	state.filters.restore({ ...state.filters.values, q: '' });
	const read = state.loadFirstPage();
	state.dispose();
	expect(signal?.aborted).toBe(true);
	pending.resolve({ guardians: [guardian('late')], students: [], totalGuardians: 1 });
	await read;
	expect(state.guardians).toEqual([]);
});

test('guardian picker invalidates a previous actor and cannot repopulate after reset', async () => {
	let actor = 'first';
	const slow = deferred<Guardian[]>();
	const state = new GuardianPickerState({
		schoolId: () => 'school', scope: () => actor, list: async () => actor === 'first' ? [guardian('a')] : slow.promise,
	});
	await state.ensureLoaded();
	expect(state.guardians[0]?.id).toBe('a');
	actor = 'second';
	const pending = state.ensureLoaded();
	expect(state.guardians).toEqual([]);
	state.reset();
	slow.resolve([guardian('b')]);
	await pending;
	expect(state.loaded).toBe(false);
	expect(state.guardians).toEqual([]);
});

test('relationship service excludes the edited guardian from occupied priorities and rejects double submit', async () => {
	const existing = { ...guardianRelationshipDraft(), relationship: 'mother', id: 'link', studentId: 'a', guardianId: 'g', schoolId: 'school', emergencyContactPriority: 1 };
	const saved = deferred<typeof existing>();
	let updates = 0;
	const service = createRelationshipService({
		links: async () => [existing, { ...existing, guardianId: 'other', emergencyContactPriority: 2 }],
		link: async () => { throw new Error('Expected update'); },
		update: async () => { updates++; return saved.promise; },
	});
	expect(await service.takenPriorities('a', 'g')).toEqual([2]);
	const state = new GuardianRelationshipState(service);
	const input = guardianRelationshipDraft(existing);
	const pending = state.save('g', 'a', input, existing);
	expect(await state.save('g', 'a', input, existing)).toBe(false);
	state.dispose();
	saved.resolve(existing);
	expect(await pending).toBe(false);
	expect(updates).toBe(1);
	expect(state.current).toBeUndefined();
});

test('guardian edits preserve the selected contact and explicit access removal', async () => {
	const calls: unknown[] = [];
	const { state } = directory({}, {
		update: async (input) => {
			calls.push(input);
			return { id: input.guardianId, schoolId: 'one', hasAccess: false, emailNotificationsEnabled: false, smsNotificationsEnabled: false, pushNotificationsEnabled: false, firstName: 'Mariam', lastName: 'Diop' };
		},
	});
	expect(await state.updateContact({ guardianId: 'g', firstName: ' Mariam ', lastName: ' Diop ', hasAccess: false })).toBe(true);
	expect(calls[0]).toMatchObject({ guardianId: 'g', firstName: 'Mariam', lastName: 'Diop', hasAccess: false });
	state.dispose();
});
