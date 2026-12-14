import type { FinancePayment } from '$lib/api/finance-data';
import type { PaymentService } from '$lib/application/payment';
import type { StudentBilling } from '$lib/types/school';
import type { BillingPort, FeePort, LedgerPort } from '../../src/routes/(app)/finance/application/finance';
import type { AutoBillingPort } from '../../src/routes/(app)/finance/fees/application/auto-billing';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { billDetails, billingList, refundContext } from '../../src/routes/(app)/finance/application/finance';

const { BillingPageState } = await import('../../src/routes/(app)/finance/billing/billing-page.svelte');
const { FeesPageState } = await import('../../src/routes/(app)/finance/fees/fees-page.svelte');
const { PaymentPageState } = await import('../../src/routes/(app)/finance/payment/payment-page.svelte');

const charge: StudentBilling = {
	id: 'charge', studentId: 'student', enrollmentId: 'enrollment', catalogServiceId: 'fee', label: 'Materials', accountId: 'account',
	academicYearId: 'year', total: 1000, paid: 0, remaining: 1000, availableCredit: 50, currency: 'XOF', status: 'pending', dueDate: '', installments: [],
};
const payment: FinancePayment = {
	id: 'receipt', studentId: 'student', accountId: 'account', academicYearId: 'year', amount: 1000, paymentDate: '2026-12-13', currency: 'XOF', status: 'recorded', kind: 'receipt', method: 'cash',
};
function environment() {
	const ctx = { schoolId: 'school', academicYearId: 'year', actor: 'staff', search: 'q=Noa' };
	const url = () => new URL('https://staff.test/finance/billing?' + ctx.search);
	const identity = () => JSON.stringify([ctx.schoolId, ctx.academicYearId, ctx.actor]);
	const base = {
		scope: () => ({ schoolId: ctx.schoolId, academicYearId: ctx.academicYearId }),
		identity,
		key: (part: string) => identity() + part,
		versions: () => ({ markLoaded() {}, hasLoaded: () => true, isStale: () => false }),
	};
	const service = fakePort<PaymentService>({ today: () => '2026-12-13', readKey: identity });
	return { ctx, url, base, service };
}

test('an empty school context suppresses billing reads and a bill exposes its student account', async () => {
	const { base, ctx } = environment();
	const port = fakePort<BillingPort>({
		...base, catalog: async () => [], bills: async () => ({ rows: [charge], total: 1 }),
	});
	const { accounts } = await billingList(port, {});
	expect(accounts).toEqual([{ id: 'account', studentId: 'student', academicYearId: 'year', currency: 'XOF', availableBalance: 50 }]);
	ctx.schoolId = '';
	expect(await billingList(fakePort<BillingPort>(base), {})).toEqual({ billing: [], fees: [], accounts: [], students: [] });
});

test('billing detail stops between reads when the drawer closes', async () => {
	const response = deferred<StudentBilling>();
	const port = fakePort<BillingPort>({ detail: () => response.promise });
	let open = true;
	const pending = billDetails(port, charge.id, () => open);
	open = false;
	response.resolve(charge);
	expect((await pending).enrollment).toBeNull();
});

test('the fee draft publishes a trimmed active fee only in its original school', async () => {
	const { base, ctx } = environment();
	const draft = { name: ' Materials ', category: 'materials' as const, amount: 1000 };
	const late = deferred<string>();
	let count = 0;
	const page = new FeesPageState(fakePort<AutoBillingPort>({}), fakePort<FeePort>({
		...base, currency: () => 'XOF', catalog: async () => [],
		create: async (input) => {
			expect(input.status).toBe('active');
			return ++count === 1 ? 'fee' : late.promise;
		},
	}));
	await page.refreshSlice();
	expect(await page.createFee(draft)).toBe('fee');
	expect(page.fees[0]).toMatchObject({ id: 'fee', name: 'Materials', currency: 'XOF', status: 'active' });
	const saving = page.createFee(draft);
	ctx.schoolId = 'other';
	expect(page.fees).toEqual([]);
	late.resolve('other-fee');
	expect(await saving).toBeNull();
	expect(page.fees).toEqual([]);
	page.dispose();
});

test('billing pagination retries a rejection, de-duplicates overlapping rows and drops stale filters', async () => {
	const { ctx, url, base, service } = environment();
	const offsets: number[] = [];
	const later = deferred<{ rows: StudentBilling[]; total: number }>();
	const page = new BillingPageState(url, service, fakePort<BillingPort>({
		...base, bills: async (filters, offset = 0) => {
			expect(filters.search).toBe('Noa');
			offsets.push(offset);
			if (offsets.length === 1)
				throw new Error('offline');
			if (offset === 1)
				return { rows: [charge, { ...charge, id: 'second' }], total: 4 };
			return later.promise;
		},
	}));
	page.applySlice({ billing: [charge], total: 4, fees: [], accounts: [], students: [] });
	await page.loadMore();
	expect(page.moreError).toBe(true);
	await page.loadMore();
	expect(page.moreError).toBe(false);
	expect(page.billing.map(row => row.id)).toEqual(['charge', 'second']);
	const pending = page.loadMore();
	await page.loadMore();
	ctx.search = 'q=Sam';
	later.resolve({ rows: [{ ...charge, id: 'third' }], total: 4 });
	await pending;
	expect(offsets).toEqual([1, 1, 3]);
	expect(page.billing).toHaveLength(2);
	page.dispose();
	expect(page.billing).toEqual([]);
});

test('a second ledger refresh wins, and a year change immediately hides the older receipts', async () => {
	const { url, ctx, base, service } = environment();
	const old = deferred<{ rows: FinancePayment[]; total: number }>();
	let reads = 0;
	const page = new PaymentPageState(url, service, fakePort<LedgerPort>({
		...base, receipts: async () => ++reads === 1 ? old.promise : { rows: [payment], total: 1 },
	}));
	const pending = page.refreshSlice();
	await page.refreshSlice();
	old.resolve({ rows: [], total: 0 });
	await pending;
	expect(page.payments.map(row => row.id)).toEqual(['receipt']);
	ctx.academicYearId = 'next-year';
	expect(page.payments).toEqual([]);
	page.dispose();
});

test('a changed actor stops refund lookup before querying student names', async () => {
	const { ctx, base } = environment();
	const original = base.identity();
	const result = await refundContext(fakePort<LedgerPort>({
		...base, accounts: async () => {
			ctx.actor = 'other';
			return [{ id: 'account', studentId: 'student', academicYearId: 'year', currency: 'XOF', availableBalance: 50 }];
		},
	}), () => original === base.identity());
	expect(result).toBeNull();
});

test('targeted credit and payment reversal preserve the chosen account, charge and allocation identities', async () => {
	const { url, base, service } = environment();
	const calls: unknown[] = [];
	const send = async (input: unknown) => { calls.push(input); return false; };
	const billing = new BillingPageState(url, service, fakePort<BillingPort>({ ...base, allocate: send }));
	const payments = new PaymentPageState(url, service, fakePort<LedgerPort>({ ...base, reverse: send }));
	const plan = { mode: 'targeted' as const, targets: [{ chargeId: charge.id, amount: 50 }] };
	expect(await billing.performAllocateAccountBalance({ accountId: 'account', allocation: plan })).toBe(false);
	expect(await payments.performReversePayment({ paymentId: payment.id, reverseAllocationIds: ['allocation'] })).toBe(false);
	expect(calls).toEqual([
		{ accountId: 'account', allocation: plan },
		{ paymentId: 'receipt', reverseAllocationIds: ['allocation'] },
	]);
});

test('reconciliation ignores late school totals after a switch, overlapping refresh or teardown', async () => {
	const { ReconciliationPageState } = await import('../../src/routes/(app)/configuration/tools/finance-checks/reconciliation-page.svelte');
	const totals = { schoolId: 'school', accounts: [], charges: [], balanced: true };
	let scope = 'school/year';
	let next = deferred<typeof totals>();
	const page = new ReconciliationPageState({ identity: () => scope, read: () => next.promise });
	const old = page.refreshSlice();
	scope = 'school/next';
	next.resolve(totals);
	await old;
	expect(page.reconciliation).toBeNull();
	const stale = next = deferred<typeof totals>();
	const slow = page.refreshSlice();
	next = deferred<typeof totals>();
	const fast = page.refreshSlice();
	next.resolve(totals);
	await fast;
	stale.resolve({ ...totals, balanced: false });
	await slow;
	expect(page.reconciliation?.balanced).toBe(true);
	next = deferred<typeof totals>();
	const pending = page.refreshSlice();
	page.dispose();
	next.resolve(totals);
	await pending;
	expect(page.reconciliation).toBeNull();
});
