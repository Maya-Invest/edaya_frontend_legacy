import { ApiError } from '@maya-invest/edaya-api-client';
import type { HistoryPage, HistoryPort } from '../../src/routes/(app)/school/family-feedback/application/campaigns';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, mock, test } from 'bun:test';

function row(id: string): HistoryPage['items'][number] {
	return {
		id, title: id, templateTitle: 'Template', allowComment: true, status: 'closed', academicYearId: 'year',
		academicPeriodId: null, classCount: 1, targetCount: 1, eligibleSlotCount: 2, completedSlotCount: 1,
		opensAt: null, closesAt: null, publishedAt: null,
	};
}
function setup() {
	const getStaffFeedbackHistory = mock<HistoryPort['list']>(async () => ({ items: [row('first')], total: 2, nextCursor: 'page-two' }));
	return { getStaffFeedbackHistory, port: fakePort<HistoryPort>({ list: getStaffFeedbackHistory }) };
}
const { FamilyFeedbackHistory } = await import('../../src/routes/(app)/school/family-feedback/lib/family-feedback-history.svelte');

test('campaign history retries the same cursor and clears the list after a revoked grant', async () => {
	const clear = mock(() => {});
	const { port, getStaffFeedbackHistory } = setup();
	const history = new FamilyFeedbackHistory(port, () => ({ q: '', status: 'all', lang: 'en', scope: 'staff', academicYearId: 'year' }), clear);
	await history.refresh();
	getStaffFeedbackHistory.mockRejectedValueOnce(new ApiError(503, {}));
	await history.more();
	expect(history.failed).toBe('more');
	expect(history.current?.items.map(row => row.id)).toEqual(['first']);
	getStaffFeedbackHistory.mockRejectedValueOnce(new ApiError(403, {}));
	await history.more();
	expect(history.denied).toBe(true);
	expect(history.current).toBeUndefined();
	expect(clear).toHaveBeenCalledTimes(1);
	expect(getStaffFeedbackHistory.mock.calls.slice(-2).map(([input]) => input.cursor)).toEqual(['page-two', 'page-two']);
});

test('a delayed campaign continuation cannot append rows to a different search', async () => {
	let q = '';
	const { port, getStaffFeedbackHistory } = setup();
	const history = new FamilyFeedbackHistory(port, () => ({ q, status: 'all', lang: 'en', scope: 'staff', academicYearId: 'year' }), () => {});
	await history.refresh();
	const held = deferred<HistoryPage>();
	getStaffFeedbackHistory.mockImplementationOnce(async () => held.promise);
	const continuation = history.more();
	const signal = getStaffFeedbackHistory.mock.lastCall![1];
	q = 'Topic 060';
	getStaffFeedbackHistory.mockResolvedValueOnce({ items: [row('campaign-60')], total: 1, nextCursor: null });
	await history.refresh();
	expect(getStaffFeedbackHistory.mock.lastCall![0]).toMatchObject({ academicYearId: 'year', lang: 'en', q });
	expect(signal?.aborted).toBe(true);
	held.resolve({ items: [row('stale')], total: 2, nextCursor: null });
	await continuation;
	expect(history.current?.items.map(row => row.id)).toEqual(['campaign-60']);
});
