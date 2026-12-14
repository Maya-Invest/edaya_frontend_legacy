import { deferred, testClock } from '@edaya/web-testing';
import { beforeEach, expect, test } from 'bun:test';


type Session = { data: { session: object } | null; error: { status: number } | null };
let session: () => Promise<Session>;
const destinations: string[] = [];
let completions = 0;
const scope = { scopeGeneration: 0, yearId: 'year' };
const options = { contacts: [{ id: 'contact', channel: 'sms' as const, hint: '***1234' }], expiries: { week: 1000 }, active: null };
let load: () => Promise<typeof options>;
let issue: (body: { requestId: string }) => Promise<{ status: string }>;
const requests: string[] = [];
const entry = {
	restore: () => session(),
	login: async () => { destinations.push('/login'); },
	complete: async () => { completions++; return true; },
};
const port = {
	scope: () => scope.scopeGeneration,
	id: testClock().id,
	options: () => load(),
	issue: (_teacherId: string, input: { requestId: string }) => issue(input),
};

const { RootEntryState } = await import('../../src/routes/root-entry-state.svelte');
const { TeacherQuickLoginState } = await import('../../src/routes/(app)/school/teachers/[[id]]/(tabs)/profile/teacher-quick-login-state.svelte');

beforeEach(() => {
	session = async () => ({ data: null, error: null });
	load = async () => options;
	issue = async (body) => { requests.push(body.requestId); return { status: 'active' }; };
	destinations.length = 0;
	requests.length = 0;
	completions = 0;
	scope.scopeGeneration = 0;
});

test('root entry preserves anonymous, signed-in and retry behavior', async () => {
	const state = new RootEntryState(entry);
	await state.enterApp();
	expect(destinations).toEqual(['/login']);
	session = async () => ({ data: null, error: { status: 503 } });
	await state.enterApp();
	expect(state.failed).toBe(true);
	session = async () => ({ data: { session: {} }, error: null });
	await state.enterApp();
	expect(state.failed).toBe(false);
	expect(completions).toBe(1);
});

test('root entry ignores a session response after unmount', async () => {
	const pending = deferred<Session>();
	session = () => pending.promise;
	const state = new RootEntryState(entry);
	const entering = state.enterApp();
	state.dispose();
	pending.resolve({ data: null, error: null });
	await entering;
	expect(destinations).toEqual([]);
});

test('quick login retains request identity after failure and refreshes after success', async () => {
	const state = new TeacherQuickLoginState('teacher', port);
	state.identifierId = 'contact';
	state.show();
	issue = async (body) => { requests.push(body.requestId); throw new Error('offline'); };
	await state.issue();
	expect(state.open).toBe(true);
	expect(state.busy).toBe(false);
	issue = async (body) => { requests.push(body.requestId); return { status: 'active' }; };
	await state.issue();
	expect(requests[1]).toBe(requests[0]);
	expect(state.notice).toBe('quick.sent');
	expect(state.open).toBe(false);
	expect(state.options).toEqual(options);
	state.dispose();
});

test('quick login discards an old scope response and prevents stale writes', async () => {
	const pending = deferred<typeof options>();
	load = () => pending.promise;
	const state = new TeacherQuickLoginState('teacher', port);
	state.start();
	scope.scopeGeneration++;
	pending.resolve(options);
	await Promise.resolve();
	expect(state.options).toBeUndefined();
	await state.issue();
	expect(requests).toEqual([]);
	state.dispose();
});
