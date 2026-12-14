import type { CorrectionDependencies, CorrectionItem } from '../../../../../src/routes/(app)/school/corrections/corrections-page.svelte';
import { deferred, fakePort } from '@edaya/web-testing';
import { describe, expect, it, mock } from 'bun:test';

const { CorrectionsPageState } = await import('../../../../../src/routes/(app)/school/corrections/corrections-page.svelte');
const url = (search = '') => new URL(`http://localhost/school/corrections${search}`);
const items = (start: number, count: number) => Array.from({ length: count }, (_, index) => ({ id: `correction-${start + index}` } as CorrectionItem));
const response = (start: number, count: number, total = 53) => ({ items: items(start, count), total, offset: start, limit: 25, filters: { classes: [], teachers: [], students: [] } });
function createState(list: CorrectionDependencies['service']['list'], scope = { scopeGeneration: 0 }) {
	return new CorrectionsPageState(fakePort<CorrectionDependencies>({
		scope,
		error: () => {},
		service: fakePort<CorrectionDependencies['service']>({
			list,
			get: async () => fakePort({}),
		}),
	}));
}

describe('correction infinite loading', () => {
	it('appends all batches and retains them across drawer navigation', async () => {
		const list = mock(async ({ offset }: { offset: number }) => response(offset, Math.min(25, 53 - offset)));
		const state = createState(list);
		await state.query(url());
		await state.loadMore();
		expect(state.items).toHaveLength(50);
		await state.query(url('?correction=correction-40'));
		await state.query(url());
		expect(list).toHaveBeenCalledTimes(2);
		expect(state.items).toHaveLength(50);
		await state.loadMore();
		expect(state.items).toHaveLength(53);
		expect(state.hasMore).toBe(false);
		expect(list.mock.calls.map(([input]) => input.offset)).toEqual([0, 25, 50]);
		state.dispose();
	});

	it('ignores an older batch after filters change', async () => {
		let finishOld!: (value: ReturnType<typeof response>) => void;
		const list = mock(async ({ offset, workflow }: { offset: number; workflow?: string }) => {
			if (offset > 0)
				return await new Promise<ReturnType<typeof response>>((resolve) => { finishOld = resolve; });
			return workflow ? response(100, 3, 3) : response(0, 25);
		});
		const state = createState(list);
		await state.query(url());
		const pending = state.loadMore();
		await state.query(url('?workflow=attendance'));
		finishOld(response(25, 25));
		await pending;
		expect(state.items.map(item => item.id)).toEqual(items(100, 3).map(item => item.id));
		expect(state.loadingMore).toBe(false);
		expect(state.hasMore).toBe(false);
		state.dispose();
	});

	it('blocks concurrent loads and consumes overlapping rows without duplicates', async () => {
		const batch = deferred<ReturnType<typeof response>>();
		const list = mock(async ({ offset }: { offset: number }) => offset === 0 ? response(0, 25) : batch.promise);
		const state = createState(list);
		await state.query(url());
		const pending = state.loadMore();
		await state.loadMore();
		expect(list).toHaveBeenCalledTimes(2);
		batch.resolve(response(24, 25));
		await pending;
		expect(state.items).toHaveLength(49);
		expect(new Set(state.items.map(item => item.id)).size).toBe(49);
		state.dispose();
	});

	it('preserves rows on a failed batch and retries the same offset', async () => {
		const list = mock(async ({ offset }: { offset: number }) => response(offset, 25));
		const state = createState(list);
		await state.query(url());
		list.mockRejectedValueOnce(new Error('offline'));
		await state.loadMore();
		expect(state.items).toHaveLength(25);
		expect(state.loadMoreError).toBe(true);
		expect(state.loadingMore).toBe(false);
		state.loadMoreError = false;
		await state.loadMore();
		expect(state.items).toHaveLength(50);
		expect(list.mock.calls.map(([input]) => input.offset)).toEqual([0, 25, 25]);
		state.dispose();
	});

	it('discards a response when academic scope changes before refresh starts', async () => {
		const batch = deferred<ReturnType<typeof response>>();
		const list = mock(async ({ offset }: { offset: number }) => offset === 0 ? response(0, 25) : batch.promise);
		const academicContext = { scopeGeneration: 1 };
		const state = createState(list, academicContext);
		await state.query(url());
		const pending = state.loadMore();
		academicContext.scopeGeneration += 1;
		batch.resolve(response(25, 25));
		await pending;
		expect(state.items).toHaveLength(25);
		state.dispose();
	});

	it('drops pending results on disposal', async () => {
		const entered = deferred<void>();
		const result = deferred<ReturnType<typeof response>>();
		const state = createState(async () => {
			entered.resolve();
			return result.promise;
		});
		const pending = state.query(url());
		await entered.promise;
		state.dispose();
		result.resolve(response(0, 10));
		await pending;
		expect(state.items).toHaveLength(0);
		expect(state.hasLoadedList).toBe(false);
	});
});
