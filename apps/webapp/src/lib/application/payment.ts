import type { AllocationMode, AllocationPlan, PaymentMethod, StudentFinanceSummary } from '$lib/api/finance-types';
import type { StudentBilling } from '$lib/types/school';

interface Receipt {
	studentId: string;
	accountId?: string;
	amount: number;
	method: PaymentMethod;
	reference: string;
	notes: string;
	successMessage: string;
}

export interface PaymentPort {
	currency: () => string;
	academicYear: () => string;
	identity: () => string;
	readKey: () => string;
	now: () => number;
	allowed: (permission: 'PAYMENT_RECORD' | 'PAYMENT_ALLOCATE', context: { studentId: string; classId?: string }) => boolean;
	outstanding: (studentId: string) => Promise<StudentBilling[]>;
	summary: (studentId: string, academicYearId: string) => Promise<Pick<StudentFinanceSummary, 'accountId' | 'available'>>;
	record: (input: Receipt & { academicYearId: string; paymentDate: string; allocation: AllocationPlan }) => Promise<boolean>;
}

export function paymentService(port: PaymentPort) {
	return {
		currency: port.currency,
		identity: port.identity,
		readKey: () => JSON.stringify([port.identity(), port.readKey()]),
		today: () => new Date(port.now()).toISOString().slice(0, 10),
		async load(studentId: string) {
			const year = port.academicYear();
			const [charges, summary] = await Promise.all([port.outstanding(studentId), port.summary(studentId, year)]);
			return { charges, accountId: summary.accountId, available: summary.available.amount };
		},
		permitted(mode: AllocationMode, context: { studentId: string; classId?: string }) {
			return port.allowed('PAYMENT_RECORD', context) && (mode === 'account_only' || port.allowed('PAYMENT_ALLOCATE', context));
		},
		record(receipt: Receipt, day: string, mode: AllocationMode, allocations: { chargeId: string; amount: number }[]) {
			return port.record({
				...receipt,
				academicYearId: port.academicYear(),
				paymentDate: new Date(`${day}T12:00:00`).toISOString(),
				allocation: mode === 'targeted' ? { mode, targets: allocations.map(({ chargeId, amount }) => ({ chargeId, amount })) } : { mode },
			});
		},
	};
}

export type PaymentService = ReturnType<typeof paymentService>;
