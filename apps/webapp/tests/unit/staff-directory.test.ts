import type { StaffMember } from '$lib/types/school';
import type { StaffDirectory } from '../../src/routes/(app)/school/staff/application/directory';
import type { StaffPort } from '../../src/routes/(app)/school/staff/application/staff';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';

const { StaffPageState } = await import('../../src/routes/(app)/school/staff/staff-page.svelte');
const draft = { firstName: ' Awa ', lastName: ' Ba ', email: ' colleague@edaya.test ', profileRole: 'secretary', permissionProfileId: 'directory' };
const scope = { schoolId: 'school', academicYearId: 'year' };
const binding = { id: 'binding', ...scope, profileId: 'directory', staffId: 'new', customScopes: [], useDefaultScopes: true, warnings: [], sortOrder: 0 };
const permissionData = { assignments: [], catalog: [], bindings: [binding], profiles: [], defaults: [], defaultScopeLabels: {} };
const member: StaffMember = { id: 'new', name: 'Awa Ba', email: 'colleague@edaya.test', role: 'secretary', isActive: true, classes: [], department: '', initials: 'AB' };

function setup(overrides: Partial<StaffDirectory> = {}, commands: Partial<StaffPort> = {}) {
	const effects: string[] = [];
	let actor = 'one';
	const directory = fakePort<StaffDirectory>({
		directoryQueries: true, navigate: href => effects.push(href), classes: [],
		identity: () => actor, scope: () => scope,
		permissions: async () => permissionData,
		form: async () => ({ profiles: [], catalog: [] }),
		commands: fakePort<StaffPort>({
			schoolId: () => scope.schoolId, creation: () => ({ id: 'new', requestId: 'new' }),
			mutate: options => executeMutation(options, { success: text => effects.push(text), error: text => effects.push(text), translate: key => key, bump: key => effects.push(key) }),
			...commands,
		}),
		...overrides,
	});
	const url = new URL('https://example.test/school/staff/new/permissions');
	const state = new StaffPageState(() => url, directory);
	return { state, effects, switchActor: () => { actor = 'two'; } };
}

test('staff registration trims values, issues a single invitation and applies the profile after confirmation', async () => {
	const registered = deferred<unknown>();
	const calls: unknown[] = [];
	const { state, effects } = setup({}, {
		register: async (input) => { calls.push(input); return registered.promise; },
		apply: async (input) => { calls.push(input); return { ...binding, resolution: { changes: [], warnings: [] } }; },
	});
	const save = state.createStaff(draft);
	const duplicate = state.createStaff({ ...draft });
	expect(calls).toHaveLength(1);
	expect(calls[0]).toMatchObject({ id: 'new', requestId: 'new', firstName: 'Awa', lastName: 'Ba', email: member.email, sendAccountInvitation: true });
	expect(state.visibleStaff.map(row => row.name)).toEqual(['Awa Ba']);
	registered.resolve(member);
	expect(await Promise.all([save, duplicate])).toEqual(['new', 'new']);
	expect(calls[1]).toEqual({ staffId: 'new', profileId: 'directory', academicYearId: 'year', useDefaultScopes: true, customScopes: [] });
	expect(calls).toHaveLength(2);
	expect(state.staffPermissionProfileBindings).toEqual([binding]);
	expect(effects).toEqual(['staff', 'staff']);
	state.dispose();
});

test('failed registration rolls back while a rejected profile preserves the saved staff member for retry', async () => {
	let failed = true;
	const { state, effects } = setup({}, {
		register: async () => {
			if (failed) throw new Error('registration failed');
			return member;
		},
		apply: async () => { throw new Error('profile failed'); },
	});
	expect(await state.createStaff(draft)).toBeNull();
	expect(state.totalStaff).toBe(0);
	expect(state.findStaff('new')).toBeUndefined();
	failed = false;
	expect(await state.createStaff(draft)).toBe('new');
	expect(state.totalStaff).toBe(1);
	expect(state.staffPermissionProfileBindings).toEqual([]);
	expect(effects).toEqual(['registration failed', 'staff', 'profile failed']);
	state.dispose();
});

test('permission previews never invalidate or reload a saved profile', async () => {
	const calls: unknown[] = [];
	const { state, effects } = setup({}, { apply: async (input) => {
		calls.push(input);
		return { ...binding, resolution: { changes: [], warnings: [] } };
	} });
	const input = { staffId: 'new', profileId: 'directory', useDefaultScopes: false, customScopes: [] };
	await state.previewProfileAssignment(input);
	expect(calls).toEqual([{ ...input, previewOnly: true }]);
	expect(effects).toEqual([]);
	expect(state.staffPermissionDataKey).toBeNull();
	await state.applyPermissionProfile(input);
	expect(calls[1]).toEqual({ ...input, academicYearId: 'year' });
	expect(state.hasStaffPermissionData('school:year')).toBe(true);
	expect(effects).toEqual(['staff']);
	state.dispose();
});

test('actor switching invalidates the cached permissions and discards late form and catalog responses', async () => {
	const late = deferred<typeof permissionData>();
	const { state, switchActor } = setup({ permissions: async () => late.promise });
	const catalog = state.loadPermissionData();
	const form = state.creationPermissionData.load('school');
	switchActor();
	late.resolve(permissionData);
	await Promise.all([catalog, form]);
	expect(state.staffPermissionProfileBindings).toEqual([]);
	expect(state.creationPermissionData.data).toBeNull();
	expect(state.creationPermissionData.loading).toBe(false);
	await state.loadPermissionData();
	expect(state.hasStaffPermissionData('school:year')).toBe(true);
	state.dispose();
});

test('switching actor between registration and profile binding prevents the second write', async () => {
	const request = deferred<unknown>();
	const { state, effects, switchActor } = setup({}, { register: () => request.promise });
	const save = state.createStaff(draft);
	switchActor();
	request.resolve(member);
	expect(await save).toBeNull();
	expect(effects).toEqual([]);
	state.dispose();
});

test('teardown aborts the detail and list reads and suppresses late results', async () => {
	const signals: AbortSignal[] = [];
	const { state } = setup({
		page: async (query, signal) => {
			signals.push(signal);
			return { staff: [member], result: { total: 1, assignments: [], classSubjects: [] } };
		},
		detail: async (id, school, signal) => { signals.push(signal); return member; },
	});
	const page = state.loadFirstPage();
	const drawer = state.ensureSelectedStaff('new');
	state.dispose();
	expect(signals.map(value => value.aborted)).toEqual([true, true]);
	await expect(page).rejects.toMatchObject({ name: 'AbortError' });
	expect(await drawer).toBe(false);
	expect(state.staff).toEqual([]);
});

test('staff edits normalize identity fields and distinguish omitted and cleared phone values', async () => {
	const calls: unknown[] = [];
	const { state } = setup({}, { update: async input => { calls.push(input); return true; } });
	const data = { staffId: 'new', firstName: ' Awa ', lastName: ' Ba ', email: ' ' };
	expect(await state.updateProfile(data)).toBe(true);
	expect(await state.updateProfile({ ...data, phone: '  ' })).toBe(true);
	const expected = { staffId: 'new', firstName: 'Awa', lastName: 'Ba', email: null, profileRole: null };
	expect(calls).toEqual([expected, { ...expected, phone: null }]);
	state.dispose();
});
