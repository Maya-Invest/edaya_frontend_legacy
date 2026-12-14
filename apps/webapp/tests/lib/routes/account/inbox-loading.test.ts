import type { InboxPort } from '../../../../src/routes/(app)/account/inbox/application/inbox';
import { deferred, fakePort } from '@edaya/web-testing';
import { ApiError } from '@maya-invest/edaya-api-client';
import { describe, expect, it, mock } from 'bun:test';
import { personalInbox } from '../../../../src/routes/(app)/account/inbox/application/inbox';

const { InboxPageState: State } = await import('../../../../src/routes/(app)/account/inbox/inbox-page.svelte');
function delivery(index: number) {
	return {
		id: `delivery-${index}`,
		subjectId: 'login',
		recipientKind: 'staff' as const,
		recipientId: 'staff',
		title: 'Notice',
		body: 'Saved message',
		status: 'sent' as const,
		sentAt: '2026-10-27T12:00:00Z',
	};
}
const batch = (offset: number, total = 53) => Array.from({ length: Math.min(25, total - offset) }, (_, index) => delivery(offset + index));
function inbox(
	deliveries: {
		list: (input: { $offset: number }) => Promise<ReturnType<typeof batch>>;
		count: () => Promise<{ count: number }>;
		get?: () => Promise<ReturnType<typeof delivery>>;
	},
	overrides: Partial<InboxPort> = {},
) {
	const profile = { userId: 'staff' };
	const recipient = () => ({ subjectId: 'login', recipientKind: 'staff' as const, recipientId: profile.userId });
	const service = personalInbox(
		fakePort<InboxPort>({
			identity: () => profile.userId,
			recipient,
			page: async () => ({ deliveries: await deliveries.list({ $offset: 0 }), total: (await deliveries.count()).count }),
			more: (_, __, offset) => deliveries.list({ $offset: offset }),
			find: async () => deliveries.get?.(),
			denied: () => new ApiError(403, {}),
			read: async () => {
				throw new Error('Unexpected mark as read');
			},
			...overrides,
		}),
	);
	return { ...service, profile, versions: { markLoaded() {}, isStale: () => false, hasLoaded: () => false } };
}

describe('personal inbox selection and paging', () => {
	it('retains appended results and pagination while opening and closing inspection', async () => {
		const list = mock(async (input: { $offset: number }) => batch(input.$offset));
		const count = mock(async () => ({ count: 53 }));
		const get = mock(async () => delivery(99));
		const service = inbox({ list, count, get });
		let url = new URL('http://local/account/inbox?status=unread');
		const state = new State(() => url, service);
		await state.queryListPage()(url);
		expect(state.total).toBe(53);
		await state.loadMore();
		expect(state.deliveries).toHaveLength(50);
		url = new URL('http://local/account/inbox/delivery-40?status=unread');
		await state.queryListPage()(url);
		expect(state.selected?.id).toBe('delivery-40');
		expect(state.deliveries).toHaveLength(50);
		expect(list).toHaveBeenCalledTimes(2);
		expect(count).toHaveBeenCalledTimes(1);
		expect(get).not.toHaveBeenCalled();
		url = new URL('http://local/account/inbox?status=unread');
		await state.queryListPage()(url);
		expect(state.selected).toBeUndefined();
		await state.loadMore();
		expect(state.deliveries).toHaveLength(53);
		expect(state.hasMore).toBe(false);
		expect(list.mock.calls.map(([input]) => input.$offset)).toEqual([0, 25, 50]);
	});
	it('loads direct links independently of the matching page and rejects another recipient profile', async () => {
		const list = mock(async () => []);
		const count = mock(async () => ({ count: 0 }));
		let selected = delivery(99);
		const get = mock(async () => selected);
		const service = inbox({ list, count, get });
		const url = new URL('http://local/account/inbox/delivery-99?search=unmatched');
		const state = new State(() => url, service);
		await state.queryListPage()(url);
		expect(state.selected?.id).toBe('delivery-99');
		expect(state.total).toBe(0);
		selected = { ...selected, recipientId: 'other-profile' };
		await expect(state.loadSlice(url)).rejects.toBeInstanceOf(ApiError);
		service.profile.userId = 'other-profile';
		expect(state.selected).toBeUndefined();
		expect(state.deliveries).toEqual([]);
	});
	it('drops stale results when the selected profile changes during a request', async () => {
		let finish!: (rows: ReturnType<typeof batch>) => void;
		let started!: () => void;
		const ready = new Promise<void>((resolve) => {
			started = resolve;
		});
		const list = mock(
			async () =>
				new Promise<ReturnType<typeof batch>>((resolve) => {
					finish = resolve;
					started();
				}),
		);
		const service = inbox({ list, count: async () => ({ count: 53 }) });
		const url = new URL('http://local/account/inbox');
		const state = new State(() => url, service);
		const pending = state.queryListPage()(url);
		await ready;
		service.profile.userId = 'new-profile';
		finish(batch(0));
		await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
		expect(state.slice).toBeNull();
		expect(state.deliveries).toEqual([]);
	});
});

it('does not apply a late explicit read after teardown', async () => {
	const pending = deferred<boolean>();
	const read = mock(() => pending.promise);
	const service = inbox({ list: async () => batch(0), count: async () => ({ count: 53 }) }, { read });
	const url = new URL('http://local/account/inbox/delivery-1');
	const state = new State(() => url, service);
	await state.queryListPage()(url);
	const first = state.markDeliveryRead('delivery-1');
	expect(await state.markDeliveryRead('delivery-1')).toBe(false);
	state.clear();
	pending.resolve(true);
	expect(await first).toBe(false);
	expect(read).toHaveBeenCalledTimes(1);
	expect(state.slice).toBeNull();
	expect(state.markingRead).toBe(false);
});

it('retries a failed page and advances over duplicate deliveries using server offsets', async () => {
	const more = mock(async () => [delivery(24), delivery(25), delivery(25)]);
	more.mockRejectedValueOnce(new Error('offline'));
	const service = inbox({ list: async () => batch(0), count: async () => ({ count: 28 }) }, { more });
	const state = new State(() => new URL('http://local/account/inbox'), service);
	await state.queryListPage()(new URL('http://local/account/inbox'));
	await state.loadMore();
	expect(state.loadMoreError).toBe(true);
	state.loadMoreError = false;
	await state.loadMore();
	expect(state.deliveries).toHaveLength(26);
	expect(state.hasMore).toBe(false);
});
