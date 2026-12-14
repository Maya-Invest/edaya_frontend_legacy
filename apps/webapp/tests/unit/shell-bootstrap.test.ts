import { createShellBootstrap, type ShellPort } from '$lib/application/shell-bootstrap';
import { deferred, fakePort } from '@edaya/web-testing';
import { beforeEach, expect, mock, test } from 'bun:test';
import type { AppShellData } from '$lib/api/shell-data';
import { ApiError } from '@maya-invest/edaya-api-client';

const authSession = { sessionKind: 'staff', schoolId: 'school-a', userId: 'staff-a' };
const academicContext = { initAcademic: mock(() => {}), shellReady: false, yearId: '', clearShellCatalog: mock(() => {}), initFromShell: mock((_shell: AppShellData) => {}) };
let load: () => Promise<AppShellData>;
let offline = false;
const { bootstrapAppShell, ensureAcademicReady, resetAppShellBootstrap, invalidateAppShellBootstrapCache } = createShellBootstrap(fakePort<ShellPort>({
	authSession: authSession as ShellPort['authSession'],
	academicContext: fakePort<ShellPort['academicContext']>({ ...academicContext, academicReady: false, shellFailed: false, shellSections: {} }),
	configure: () => {},
	fetchAcademicContext: async () => shell(authSession.schoolId),
	getAppShellData: () => load(),
	resetSession: () => {},
	resetQueries: () => {},
	step: () => {},
	wait: async (delay) => { expect(delay).toBe(400); await Bun.sleep(0); },
	offline: () => offline,
	status: error => error instanceof ApiError ? error.status : undefined,
}));

function shell(id: string) {
	return { schools: [{ id }], academicYears: [{ id: `${id}-year` }] } as AppShellData;
}
beforeEach(() => {
	resetAppShellBootstrap();
	authSession.schoolId = 'school-a';
	authSession.userId = 'staff-a';
	academicContext.initFromShell.mockClear();
});

for (const outcome of ['success', 'failure'] as const) {
	test(`a late ${outcome} from the previous school cannot overwrite the active shell`, async () => {
		const previous = deferred<AppShellData>();
		load = () => previous.promise;
		const oldRun = bootstrapAppShell();
		await ensureAcademicReady();
		authSession.schoolId = 'school-b';
		authSession.userId = 'staff-b';
		resetAppShellBootstrap();
		const current = shell('school-b');
		load = async () => current;
		await bootstrapAppShell();
		if (outcome === 'success') previous.resolve(shell('school-a'));
		else previous.reject(new Error('obsolete request failed'));
		await oldRun;
		expect(academicContext.initFromShell.mock.calls).toEqual([[current]]);
	});
}

test('invalidation discards an older load even when the school identity is unchanged', async () => {
	const previous = deferred<AppShellData>();
	load = () => previous.promise;
	const oldRun = bootstrapAppShell();
	await ensureAcademicReady();
	invalidateAppShellBootstrapCache();
	const current = shell('school-a');
	load = async () => current;
	await bootstrapAppShell();
	previous.resolve(shell('old-revision'));
	await oldRun;
	expect(academicContext.initFromShell.mock.calls).toEqual([[current]]);
});

test('a valid empty catalog is published once for all bootstrap callers', async () => {
	const empty = { schools: [], academicYears: [] } as unknown as AppShellData;
	const read = mock(async () => empty);
	load = read;
	await Promise.all([bootstrapAppShell(), bootstrapAppShell()]);
	expect(read).toHaveBeenCalledTimes(1);
	expect(academicContext.initFromShell.mock.calls).toEqual([[empty]]);
});

test('a transient catalog failure has one shared retry', async () => {
	const current = shell('school-a');
	let attempts = 0;
	load = async () => {
		if (++attempts === 1)
			throw new ApiError(503, {});
		return current;
	};
	await Promise.all([bootstrapAppShell(), bootstrapAppShell()]);
	expect(attempts).toBe(2);
	expect(academicContext.initFromShell.mock.calls).toEqual([[current]]);
});

test.each([403, 503])('a terminal %i can be retried after failure without publishing a false empty catalog', async (status) => {
	const read = mock(async () => { throw new ApiError(status, {}); });
	load = read;
	await expect(bootstrapAppShell()).rejects.toMatchObject({ status });
	expect(read).toHaveBeenCalledTimes(status === 403 ? 1 : 2);
	expect(academicContext.initFromShell).not.toHaveBeenCalled();
	const current = shell('school-a');
	load = async () => current;
	await bootstrapAppShell();
	expect(academicContext.initFromShell.mock.calls).toEqual([[current]]);
});

test('a school change during the retry delay discards the old error and skips its next read', async () => {
	const failing = mock(async () => { throw new ApiError(502, {}); });
	load = failing;
	const previous = bootstrapAppShell();
	await ensureAcademicReady();
	await Promise.resolve();
	authSession.schoolId = 'school-b';
	const current = shell('school-b');
	load = async () => current;
	await bootstrapAppShell();
	await previous;
	expect(failing).toHaveBeenCalledTimes(1);
	expect(academicContext.initFromShell.mock.calls).toEqual([[current]]);
});

test('an offline transport failure waits for an explicit retry', async () => {
	offline = true;
	try {
		const read = mock(async () => { throw new TypeError('Offline'); });
		load = read;
		await expect(bootstrapAppShell()).rejects.toThrow('Offline');
		expect(read).toHaveBeenCalledTimes(1);
		expect(academicContext.initFromShell).not.toHaveBeenCalled();
	}
	finally {
		offline = false;
	}
});
