import { deferred, testClock } from '@edaya/web-testing';
import { beforeEach, expect, test } from 'bun:test';

interface Session { data: { session: object } | null; error: { status: number } | null }
let session: () => Promise<Session>;
const destinations: string[] = [];
let completions = 0;
const scope = { scopeGeneration: 0, yearId: 'year' };
const options = { contacts: [{ id: 'contact', channel: 'email' as const, hint: '***1234' }], expiries: { week: 1000 }, active: null };
let load: () => Promise<typeof options>;
let issue: (body: { requestId: string }) => Promise<{ status: string }>;
const requests: string[] = [];
const entry = {
	restore: () => session(),
	login: async () => { destinations.push('/login'); },
	complete: async () => { completions++; return true; },
};
const port = {
	now: () => 1000,
	hidden: () => false,
	schedule: () => () => {},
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

test('quick login excludes SMS contacts from selection and delivery', async () => {
	const state = new TeacherQuickLoginState('teacher', {
		...port,
		options: async () => ({ ...options, contacts: [{ id: 'mobile', channel: 'sms', hint: '***' }] }),
	});
	state.start();
	await Promise.resolve();
	expect(state.options?.contacts).toEqual([]);
	await state.issue();
	expect(requests).toEqual([]);
	state.dispose();
});

test('quick login retains request identity after failure and refreshes after success', async () => {
	const state = new TeacherQuickLoginState('teacher', port);
	state.start();
	await Promise.resolve();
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

test('quick login checks visibility after reveal and cancels code expiry on teardown', async () => {
	let hidden = false;
	let cancelled = 0;
	const timers: number[] = [];
	const state = new TeacherQuickLoginState('teacher', {
		...port,
		hidden: () => hidden,
		reveal: async () => ({ code: '1234' }),
		schedule: (_, delay) => {
			timers.push(delay);
			return () => { cancelled++; };
		},
	});
	state.canReveal = true;
	const pending = state.reveal();
	hidden = true;
	await pending;
	expect(state.code).toBe('');
	expect(timers).toEqual([]);
	hidden = false;
	await state.reveal();
	expect(state.code).toBe('1234');
	expect(timers).toEqual([60000]);
	state.dispose();
	state.dispose();
	expect(cancelled).toBe(1);
	expect(state.code).toBe('');
});
