import type { StudentBilling } from '../../src/lib/types/school';
import type { PaymentPort } from '../../src/lib/application/payment';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { beforeEach, describe, expect, test } from 'bun:test';
import { paymentService } from '../../src/lib/application/payment';

let version = 0;
let scope = 'school:year';
let grants = new Set(['PAYMENT_RECORD', 'PAYMENT_ALLOCATE']);
let charges: StudentBilling[] = [];
let available = 0;
let readFailure = false;
let writeResult = true;
let pendingRead: Promise<StudentBilling[]> | undefined;
let pendingWrite: Promise<boolean> | undefined;
const writes: unknown[] = [];
const charge = { id: 'charge', enrollmentId: 'enrollment', catalogServiceId: 'fee', studentId: 'student', classId: 'class', accountId: 'account', academicYearId: 'year', label: 'Tuition', currency: 'USD', total: 1000, netAmount: 1000, paid: 0, remaining: 1000, status: 'pending', installments: [], dueDate: '2026-01-01' } as StudentBilling;
const clock = testClock(Date.UTC(2026, 11, 13, 8));
function service() {
	return paymentService(fakePort<PaymentPort>({
		now: clock.now,
		currency: () => 'USD',
		identity: () => scope,
		readKey: () => String(version),
		academicYear: () => 'year',
		allowed: permission => grants.has(permission),
		outstanding: async () => {
			if (readFailure)
				throw new Error('Unavailable');
			return pendingRead ?? charges;
		},
		summary: async () => ({ accountId: 'account', available: { amount: available, currency: 'USD' } }),
		record: async (input) => {
			writes.push(input);
			return pendingWrite ?? writeResult;
		},
	}));
}
const { FinancePaymentDraft } = await import('../../src/lib/finance/payment-draft.svelte');
async function draft(preselected?: StudentBilling) {
	const result = new FinancePaymentDraft(service());
	result.reset(preselected);
	result.studentId = 'student';
	await result.loadStudent();
	return result;
}
beforeEach(() => {
	version = 0;
	scope = 'school:year';
	grants = new Set(['PAYMENT_RECORD', 'PAYMENT_ALLOCATE']);
	charges = [charge];
	available = 0;
	readFailure = false;
	writeResult = true;
	pendingRead = undefined;
	pendingWrite = undefined;
	writes.length = 0;
});
describe('shared finance payment draft', () => {
	test('starts with no selected fees and submits only explicitly selected amounts', async () => {
		available = 200;
		const state = await draft();
		state.amount = '8';
		expect(state.mode).toBe('targeted');
		expect(state.allocations).toEqual([]);
		expect(state.canSubmit).toBe(false);
		state.toggle(charge, true);
		expect(state.allocations).toMatchObject([{ chargeId: 'charge', amount: 1000 }]);
		expect(state.resultingCredit).toBe(0);
		expect(await state.submit('Saved')).toBe(true);
		expect(writes[0]).toMatchObject({ amount: 800, allocation: { mode: 'targeted', targets: [{ chargeId: 'charge', amount: 1000 }] } });
	});
	test('billing preselects only its charge while retaining other open fees', async () => {
		charges = [charge, { ...charge, id: 'other', remaining: 500 }];
		const state = await draft(charge);
		expect(state.targets).toEqual({ charge: '10' });
		expect(state.charges).toHaveLength(2);
		expect(state.canSubmit).toBe(true);
	});
	test('a student without charges can explicitly deposit without allocation permission', async () => {
		charges = [];
		grants.delete('PAYMENT_ALLOCATE');
		const state = await draft();
		state.amount = '5';
		expect(state.canSubmit).toBe(false);
		state.mode = 'account_only';
		expect(state.resultingCredit).toBe(500);
		expect(await state.submit('Saved')).toBe(true);
		expect(writes[0]).toMatchObject({ allocation: { mode: 'account_only' } });
	});
	test('blocks over-allocation, missing permissions, unavailable reads and changed workspace', async () => {
		const state = await draft(charge);
		state.targets = { charge: '11' };
		expect(state.canSubmit).toBe(false);
		state.targets = { charge: '10' };
		grants.delete('PAYMENT_ALLOCATE');
		expect(state.canSubmit).toBe(false);
		grants.add('PAYMENT_ALLOCATE');
		scope = 'other-school:year';
		expect(await state.submit('Saved')).toBe(false);
		readFailure = true;
		const failed = await draft();
		expect(failed.error).toBe(true);
		expect(failed.canSubmit).toBe(false);
		expect(writes).toHaveLength(0);
	});
	test('ignores a student response received after workspace changes', async () => {
		let resolve!: (rows: StudentBilling[]) => void;
		pendingRead = new Promise(done => { resolve = done; });
		const state = new FinancePaymentDraft(service());
		state.reset();
		state.studentId = 'student';
		const loading = state.loadStudent();
		scope = 'other-school:year';
		resolve([charge]);
		await loading;
		expect(state.charges).toEqual([]);
		expect(state.loadedStudent).toBe('');
	});
	test('prevents duplicate submissions and preserves the draft on failed writes', async () => {
		let resolve!: (success: boolean) => void;
		pendingWrite = new Promise(done => { resolve = done; });
		const state = await draft(charge);
		state.notes = 'Keep this draft';
		const first = state.submit('Saved');
		expect(await state.submit('Saved')).toBe(false);
		resolve(false);
		expect(await first).toBe(false);
		expect(writes).toHaveLength(1);
		expect(state.notes).toBe('Keep this draft');
		expect(state.targets).toEqual({ charge: '10' });
		expect(state.busy).toBe(false);
	});
	test('late reads cannot replace a second student or expose the first student after disposal', async () => {
		const old = deferred<StudentBilling[]>();
		pendingRead = old.promise;
		const state = new FinancePaymentDraft(service());
		state.reset(charge);
		const reading = state.loadStudent();
		state.studentId = 'next';
		pendingRead = undefined;
		charges = [{ ...charge, studentId: 'next', id: 'next-charge' }];
		await state.loadStudent();
		old.reject(new Error('previous student failed'));
		await reading;
		expect(state.error).toBe(false);
		expect(state.loadedStudent).toBe('next');
		expect(state.charges[0]?.id).toBe('next-charge');
		state.dispose();
		expect(state.charges).toEqual([]);
		expect(state.loadedStudent).toBe('');
		expect(await state.submit('Saved')).toBe(false);
	});

	test('a confirmed payment may invalidate the read version while preserving local noon and FIFO wire values', async () => {
		const state = await draft(charge);
		expect(state.date).toBe('2026-12-13');
		state.mode = 'fifo';
		const saved = state.submit('Paid');
		version++;
		expect(await saved).toBe(true);
		expect(state.canSubmit).toBe(false);
		expect(writes[0]).toMatchObject({
			accountId: 'account', studentId: 'student', academicYearId: 'year',
			paymentDate: new Date(2026, 11, 13, 12).toISOString(), amount: 1000, method: 'cash', successMessage: 'Paid',
		});
		expect((writes[0] as { allocation: unknown }).allocation).toEqual({ mode: 'fifo' });
	});

	test('an actor change or teardown cannot signal success for an earlier payment', async () => {
		for (const change of ['actor', 'dispose']) {
			const write = deferred<boolean>();
			pendingWrite = write.promise;
			const state = await draft(charge);
			const result = state.submit('Saved');
			if (change === 'actor')
				scope = 'second-actor';
			else
				state.dispose();
			write.resolve(true);
			expect(await result).toBe(false);
			expect(state.busy).toBe(false);
		}
	});

	test('reset while submitting cannot unlock the replacement payment', async () => {
		const state = await draft(charge);
		const first = deferred<boolean>();
		pendingWrite = first.promise;
		const old = state.submit('First');
		state.reset(charge);
		await state.loadStudent();
		const next = deferred<boolean>();
		pendingWrite = next.promise;
		const current = state.submit('Second');
		first.resolve(true);
		expect(await old).toBe(false);
		expect(state.busy).toBe(true);
		expect(await state.submit('Third')).toBe(false);
		next.resolve(true);
		expect(await current).toBe(true);
		expect(writes).toHaveLength(2);
	});
});
