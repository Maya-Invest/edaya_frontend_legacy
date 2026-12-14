import { beforeEach, describe, expect, test } from 'bun:test';
import { createRecordingSchoolClient, queryRequests } from '$tests/support/recording-school-client';
import { ApiError } from '@maya-invest/edaya-api-client';


const session = { schoolId: 'school' as string | null, userId: 'staff', grants: [] };
let recording: ReturnType<typeof createRecordingSchoolClient>;
const { NotificationLogPageState } = await import('../../src/routes/(app)/configuration/notification-log/notification-log-page.svelte');
const { queryNotificationLogPage } = await import('../../src/routes/(app)/configuration/notification-log/lib/notification-log-queries');
const { activeNotificationLogFacetCount, dayBoundary, notificationLogFilters, notificationLogRequest } = await import('../../src/routes/(app)/configuration/notification-log/lib/notification-log-filters');
const { failureCodeKey } = await import('../../src/routes/(app)/configuration/notification-log/lib/notification-log-labels');

/** A rejection created only when the transport awaits it, so no rejection goes unhandled. */
function fail(error: unknown) {
	return { then: (_resolve: unknown, reject: (reason: unknown) => void) => reject(error) };
}

function row(id: string) {
	return { id, schoolId: 'school', title: `Delivery ${id}`, status: 'sent', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z', detail: 'full', channels: [{ channel: 'email', confirmation: 'accepted_only' }] };
}

function stateAt(href: string, pageSize = 2) {
	let url = new URL(href);
	const state = new NotificationLogPageState({
		authSession: session,
		status: error => error instanceof ApiError ? error.status : undefined,
		listNotificationDeliveries: (...args) => recording.client.queries.listNotificationDeliveries(...args),
		getNotificationDeliveryInspection: (...args) => recording.client.queries.getNotificationDeliveryInspection(...args),
	}, () => url, pageSize);
	return { state, go: (next: string) => { url = new URL(next); } };
}

beforeEach(() => {
	session.schoolId = 'school';
	session.userId = 'staff';
});

describe('notification log filter codec', () => {
	test('reads every facet from the URL, rejecting unsupported values', () => {
		const url = new URL('http://local/configuration/notification-log?event=report_card.published&channel=whatsapp&outcome=accepted_only&recipient=guardian&from=2026-11-01&to=2026-11-15&source=announcement%3A42');
		expect(notificationLogFilters.read(url)).toEqual({ event: 'report_card.published', channel: 'whatsapp', outcome: 'accepted_only', recipient: 'guardian', from: '2026-11-01', to: '2026-11-15', source: 'announcement:42' });
		expect(notificationLogFilters.read(new URL('http://local/?channel=fax&outcome=delivered&event=nope'))).toMatchObject({ channel: 'all', outcome: 'all', event: 'all' });
	});

	test('writes defaults away and keeps the drawer path and unrelated parameters', () => {
		const url = new URL('http://local/configuration/notification-log/d1?channel=sms&view=table');
		const filters = { ...notificationLogFilters.read(url), channel: 'all', outcome: 'failed' };
		expect(notificationLogFilters.write(url, filters)).toBe('/configuration/notification-log/d1?view=table&outcome=failed');
		expect(activeNotificationLogFacetCount(filters)).toBe(1);
		expect(activeNotificationLogFacetCount({ ...filters, source: 'x' })).toBe(1);
	});

	test('maps facets to the server query, with day bounds in the viewer timezone', () => {
		const filters = notificationLogFilters.read(new URL('http://local/?event=incident.recorded&channel=push&outcome=uncertain&recipient=staff&from=2026-11-01&to=2026-11-02&source=%20src-1%20'));
		expect(notificationLogRequest(filters)).toEqual({
			eventKey: 'incident.recorded',
			channel: 'push',
			outcome: 'uncertain',
			recipientKind: 'staff',
			sourceKey: 'src-1',
			from: new Date('2026-11-01T00:00:00.000').toISOString(),
			to: new Date('2026-11-02T23:59:59.999').toISOString(),
		});
		expect(notificationLogRequest(notificationLogFilters.read(new URL('http://local/?from=yesterday')))).toEqual({});
		expect(dayBoundary('2026-13-45', 'start')).toBeUndefined();
	});

	test('unknown failure codes read as unrecognised rather than raw text', () => {
		expect(failureCodeKey('PROVIDER_RECEIPT_FAILED')).toBe('notificationLog.failure.PROVIDER_RECEIPT_FAILED');
		expect(failureCodeKey('SOMETHING_NEW')).toBe('notificationLog.failure.unknown');
	});
});

describe('notification log loader', () => {
	test('the page query reads the first batch with the URL filters and seeds the rows', async () => {
		recording = createRecordingSchoolClient([{ items: [row('a'), row('b')], nextOffset: 2 }]);
		const { state } = stateAt('http://local/configuration/notification-log?channel=sms&outcome=failed');

		const result = await queryNotificationLogPage(state)(new URL('http://local/configuration/notification-log?channel=sms&outcome=failed'));

		expect(result.status).toBe('ready');
		const requests = queryRequests(recording.requests, 'list-notification-deliveries');
		expect(requests).toHaveLength(1);
		expect(requests[0]?.body).toEqual({ channel: 'sms', outcome: 'failed', limit: 2, offset: 0 });
		expect(state.rows.map(entry => entry.id)).toEqual(['a', 'b']);
		expect(state.hasMore).toBe(true);
	});

	test('load more appends the next offset, deduplicates, and stops without a next offset', async () => {
		recording = createRecordingSchoolClient([
			{ items: [row('a'), row('b')], nextOffset: 2 },
			{ items: [row('b'), row('c')] },
		]);
		const { state } = stateAt('http://local/configuration/notification-log');
		await state.loadFirstPage();
		await state.loadMore();

		expect(recording.requests[1]?.body).toEqual({ limit: 2, offset: 2 });
		expect(state.rows.map(entry => entry.id)).toEqual(['a', 'b', 'c']);
		expect(state.hasMore).toBe(false);
		await state.loadMore();
		expect(recording.requests).toHaveLength(2);
	});

	test('a failed batch keeps loaded rows and retries the same offset', async () => {
		recording = createRecordingSchoolClient([{ items: [row('a'), row('b')], nextOffset: 2 }]);
		const { state } = stateAt('http://local/configuration/notification-log');
		await state.loadFirstPage();
		await state.loadMore();

		expect(state.loadMoreFailed).toBe(true);
		expect(state.rows.map(entry => entry.id)).toEqual(['a', 'b']);
		const retry = createRecordingSchoolClient([{ items: [row('c')] }]);
		recording = retry;
		await state.loadMore();
		expect(retry.requests[0]?.body).toEqual({ limit: 2, offset: 2 });
		expect(state.loadMoreFailed).toBe(false);
		expect(state.rows.map(entry => entry.id)).toEqual(['a', 'b', 'c']);
	});

	test('a filter change discards a late page from the previous query', async () => {
		let release!: (value: unknown) => void;
		const slow = new Promise(resolve => { release = resolve; });
		recording = createRecordingSchoolClient([slow, { items: [row('z')] }]);
		const { state, go } = stateAt('http://local/configuration/notification-log');
		const first = state.loadFirstPage();
		go('http://local/configuration/notification-log?channel=push');
		await state.loadFirstPage();
		release({ items: [row('stale')], nextOffset: 1 });
		await first;

		expect(state.rows.map(entry => entry.id)).toEqual(['z']);
		expect(state.hasMore).toBe(false);
	});

	test('without a school the log reads nothing', async () => {
		session.schoolId = null;
		recording = createRecordingSchoolClient([]);
		const { state } = stateAt('http://local/configuration/notification-log');
		await state.loadFirstPage();
		expect(recording.requests).toHaveLength(0);
		expect(state.rows).toEqual([]);
	});

	test('a denied read becomes the denied state, not an empty log', async () => {
		recording = createRecordingSchoolClient([fail(new ApiError(403, { code: 'forbidden' }))]);
		const { state } = stateAt('http://local/configuration/notification-log');
		const result = await queryNotificationLogPage(state)(new URL('http://local/configuration/notification-log'));
		expect(result.status).toBe('denied');
	});
});

describe('delivery inspection', () => {
	const inspection = { delivery: row('d1'), detail: 'summary_only', contactsMasked: true, channels: [] };

	test('reads the inspection by delivery ID, independent of the loaded rows', async () => {
		recording = createRecordingSchoolClient([inspection]);
		const { state } = stateAt('http://local/configuration/notification-log/d1');
		expect(state.selectedId).toBe('d1');
		await state.loadDetail('d1');

		const requests = queryRequests(recording.requests, 'get-notification-delivery-inspection');
		expect(requests[0]?.body).toEqual({ deliveryId: 'd1' });
		expect(state.detailStatus).toBe('ready');
		expect(state.detail?.detail).toBe('summary_only');
	});

	test('distinguishes denied, missing and failed reads', async () => {
		const { state } = stateAt('http://local/configuration/notification-log/d1');
		for (const [error, status] of [[new ApiError(403, {}), 'denied'], [new ApiError(404, {}), 'not_found'], [new ApiError(500, {}), 'error']] as const) {
			recording = createRecordingSchoolClient([fail(error)]);
			await state.loadDetail('d1');
			expect(state.detailStatus).toBe(status);
			expect(state.detail).toBeNull();
		}
	});

	test('a newer selection wins over a late inspection', async () => {
		let release!: (value: unknown) => void;
		recording = createRecordingSchoolClient([new Promise(resolve => { release = resolve; }), { ...inspection, delivery: row('d2') }]);
		const { state } = stateAt('http://local/configuration/notification-log/d2');
		const first = state.loadDetail('d1');
		await state.loadDetail('d2');
		release(inspection);
		await first;
		expect(state.detail?.delivery.id).toBe('d2');
	});
});
