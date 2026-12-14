import type { DashboardPort } from '../../src/routes/(app)/dashboard/application/dashboard';
import { ApiError } from '@maya-invest/edaya-api-client';
import { beforeEach, expect, mock, test } from 'bun:test';


let year: string | null = 'year';
let period: string | null = null;
let error: Error | undefined;
let delay: Promise<void> | undefined;
let transportSignal: AbortSignal | undefined;
let onRequestStart: (() => void) | undefined;
const requests: unknown[] = [];
const response = { academicYearId: 'year', academicPeriodId: null, kpis: { studentCount: 1144 } };
const versions = new Proxy<Record<string, number>>({}, {
	get: (target, key) => typeof key === 'string' ? target[key] ?? 0 : undefined,
});
const ports: DashboardPort = {
	identity: () => JSON.stringify([year, period]),
	schoolId: () => 'school',
	resolveAcademicYearIdForApi: () => year,
	resolveSelectionForApi: () => year && period ? { academicYearId: year, academicPeriodId: period } : null,
	getSchoolOverview: async (input: unknown, options?: { signal?: AbortSignal }) => {
		transportSignal = options?.signal;
		onRequestStart?.();
		requests.push(input);
		await delay;
		if (error) throw error;
		return response as Awaited<ReturnType<DashboardPort['getSchoolOverview']>>;
	},
};
const { queryDashboardListPage } = await import('../../src/routes/(app)/dashboard/lib/dashboard-queries');
const { DashboardPageState: DashboardState } = await import('../../src/routes/(app)/dashboard/dashboard-page.svelte');
const url = new URL('http://localhost/dashboard');
function owner() {
	const applySlice = mock(() => {});
	const clear = mock(() => {});
	return { applySlice, clear, query: queryDashboardListPage({ applySlice, clear }, ports) };
}
beforeEach(() => {
	year = 'year'; period = null; error = undefined; delay = undefined; requests.length = 0;
	transportSignal = undefined; onRequestStart = undefined;
	for (const key of Object.keys(versions)) delete versions[key];
});

test.each(['schoolYearEvents', 'billing', 'fees', 'payments', 'evaluations', 'reportCards'])('dashboard refreshes after %s changes and does not refetch unchanged data', async (family) => {
	const state = new DashboardState(ports, key => versions[key] ?? 0);
	await state.refreshSlice();
	expect(requests).toHaveLength(1);
	await state.invalidateIfStale();
	expect(requests).toHaveLength(1);
	versions[family] = 1;
	await state.invalidateIfStale();
	expect(requests).toHaveLength(2);
	await state.invalidateIfStale();
	expect(requests).toHaveLength(2);
});

test('a year without periods requests the overview and preserves its real counts', async () => {
	const state = owner();
	const result = await state.query(url);
	expect(result.status).toBe('ready');
	expect(result.overview?.kpis.studentCount).toBe(1144);
	expect(requests).toEqual([{ schoolId: 'school', academicYearId: 'year' }]);
	expect(state.clear).toHaveBeenCalledTimes(1);
});
test('a configured period is included; a missing year is explicitly empty', async () => {
	period = 'period';
	await owner().query(url);
	expect(requests).toEqual([{ schoolId: 'school', academicYearId: 'year', academicPeriodId: 'period' }]);
	year = null;
	expect((await owner().query(url)).status).toBe('empty');
	expect(requests).toHaveLength(1);
});
test.each([401, 403, 422, 503])('HTTP %i stays visible and can recover on retry', async (status) => {
	const state = owner();
	error = new ApiError(status, {});
	expect((await state.query(url)).status).toBe(status === 401 || status === 403 ? 'denied' : 'error');
	expect(state.applySlice).not.toHaveBeenCalled();
	error = undefined;
	expect((await state.query(url)).status).toBe('ready');
	expect(state.applySlice).toHaveBeenCalledTimes(1);
});
test('a response from an aborted school/year scope cannot seed the dashboard', async () => {
	let release!: () => void;
	delay = new Promise<void>(resolve => { release = resolve; });
	const state = owner();
	const controller = new AbortController();
	const started = new Promise<void>(resolve => { onRequestStart = resolve; });
	const pending = state.query(url, { signal: controller.signal });
	await started;
	expect(transportSignal).toBe(controller.signal);
	controller.abort();
	release();
	await expect(pending).rejects.toThrow();
	expect(state.applySlice).not.toHaveBeenCalled();
});

test('a late invalidation refresh cannot overwrite a new academic scope or a cleared dashboard', async () => {
	for (const changeYear of [false, true]) {
		const state = new DashboardState(ports);
		let release!: () => void;
		delay = new Promise<void>(resolve => { release = resolve; });
		const pending = state.refreshSlice();
		if (changeYear) year = 'next-year';
		else state.clear();
		release();
		await pending;
		expect(state.overview).toBeNull();
	}
});
