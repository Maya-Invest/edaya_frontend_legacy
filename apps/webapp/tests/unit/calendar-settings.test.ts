import type { GradeScale } from '$lib/types/report-cards';
import type { CalendarDependencies } from '../../src/routes/(app)/configuration/academic/academic-page.svelte';
import type { GradeScalePort } from '../../src/routes/(app)/configuration/grade-scales/application/scales';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { gradeScaleService } from '../../src/routes/(app)/configuration/grade-scales/application/scales';

const { AcademicPageState } = await import('../../src/routes/(app)/configuration/academic/academic-page.svelte');
const { GradeScalesPageState } = await import('../../src/routes/(app)/configuration/grade-scales/grade-scales-page.svelte');
const scale = { id: 'scale', schoolId: 'school', name: 'Language', minScore: 0, maxScore: 20, decimalPlaces: 2, revision: 1 };
const command = { id: scale.id, expectedRevision: 1, action: 'metadata' as const, metadata: { ...scale, name: 'Revised', roundingMode: 'nearest' as const } };
const saved = { ...scale, name: 'Revised', revision: 2, roundingMode: 'nearest' as const, intervalConvention: 'continuous' as const, isDefault: false, ranges: [] };

function scales(overrides: Partial<GradeScalePort> = {}) {
	let school = 'school';
	const service = gradeScaleService({
		schoolId: () => school,
		id: testClock().id,
		list: async () => [scale],
		denied: error => error === 'denied',
		configure: async () => saved,
		map: row => ({ ...scale, name: row.name, revision: row.revision }),
		async commit(request, current, updated) {
			const response = await request();
			if (current())
				updated(response);
			return response;
		},
		...overrides,
	});
	const state = new GradeScalesPageState(() => new URL('https://school.test/configuration/grade-scales'), {
		identity: () => school,
		replace: () => {},
		service,
	});
	return {
		state,
		switchSchool: () => {
			school = 'second';
		},
	};
}

test('grade scale writes include the reviewed revision and preserve the returned row across a late read', async () => {
	const read = deferred<GradeScale[]>();
	const commands: unknown[] = [];
	const { state } = scales({
		list: () => read.promise,
		configure: async (input) => {
			commands.push(input);
			return saved;
		},
	});
	state.applySlice({ scales: [scale] });
	const pending = state.refreshSlice();
	expect(await state.configureScale(command)).toBe(true);
	read.resolve([scale]);
	await pending;
	expect(state.scaleFor(scale.id)).toMatchObject({ name: 'Revised', revision: 2 });
	expect(await state.configureScale({ action: 'delete', id: scale.id, expectedRevision: 2 })).toBe(true);
	expect(state.scales).toEqual([]);
	const clock = testClock();
	expect(commands).toEqual([{ ...command, requestId: clock.id() }, { action: 'delete', id: scale.id, expectedRevision: 2, requestId: clock.id() }]);
	state.dispose();
});

test('a late grade scale mutation does not update the next school', async () => {
	const reply = deferred<typeof saved>();
	const { state, switchSchool } = scales({ configure: () => reply.promise });
	state.applySlice({ scales: [scale] });
	const pending = state.configureScale(command);
	switchSchool();
	state.applySlice({ scales: [] });
	reply.resolve(saved);
	expect(await pending).toBe(false);
	expect(state.scales).toEqual([]);
	state.dispose();
});

test('denied grade scale reads clear private data and a failed refresh preserves a confirmed record', async () => {
	let denied = false;
	const { state } = scales({
		list: async () => { throw denied ? 'denied' : new Error('offline'); },
	});
	state.applySlice({ scales: [scale] });
	await state.refreshSlice();
	expect(state.scales).toEqual([scale]);
	denied = true;
	await state.refreshSlice();
	expect(state.scales).toEqual([]);
	state.dispose();
});

test('calendar state restores a linked year and abandons refresh results after teardown', async () => {
	const read = deferred<{ yearCount: number }>();
	const navigation: string[] = [];
	const state = new AcademicPageState(() => new URL('https://school.test/configuration/academic?year=previous'), {
		year: () => 'current',
		years: () => ['current', 'previous'],
		replace: href => navigation.push(href),
		calendar: fakePort<CalendarDependencies['calendar']>({}),
		load: () => read.promise,
	});
	state.applySlice({ yearCount: 2 });
	expect(state.expandedYear).toBe('previous');
	state.setExpandedYear('current');
	expect(navigation).toEqual(['/configuration/academic?year=current']);
	const pending = state.refreshSlice();
	state.dispose();
	read.resolve({ yearCount: 4 });
	await pending;
	expect(state.slice).toBeNull();
});

test('calendar refresh recovery ignores duplicate retries and refreshes without resubmitting a write', async () => {
	const refresh = deferred<void>();
	let attempts = 0;
	const state = new AcademicPageState(() => new URL('https://school.test/configuration/academic'), {
		year: () => 'current',
		years: () => ['current'],
		replace: () => {},
		calendar: fakePort<CalendarDependencies['calendar']>({
			refresh: () => {
				attempts++;
				return refresh.promise;
			},
		}),
		load: async () => ({ yearCount: 1 }),
	});
	state.refreshFailed = true;
	const pending = state.retryRefresh();
	await state.retryRefresh();
	expect(state.refreshBusy).toBe(true);
	refresh.resolve();
	await pending;
	expect(attempts).toBe(1);
	expect(state.refreshFailed).toBe(false);
	expect(state.slice?.yearCount).toBe(1);
	state.dispose();
});
