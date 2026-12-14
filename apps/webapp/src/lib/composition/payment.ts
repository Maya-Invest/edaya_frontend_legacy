import type { StudentFinanceSummary } from '$lib/api/finance-types';
import { financeQuery } from '$lib/api/finance-client';
import { financeReadKey, financeScope, readAllBilling } from '$lib/api/finance-workspace';
import { recordPaymentMutation } from '$lib/api/mutations/billing.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { paymentService } from '$lib/application/payment';
import { authSession } from '$lib/auth/session.svelte';
import { hasPermission } from '$lib/permissions';
import { schoolScopeIdentity } from './school-scope';

export const payments = paymentService({
	currency: () => authSession.school?.financeCurrency ?? '',
	academicYear: () => financeScope().academicYearId,
	identity: schoolScopeIdentity,
	readKey: () => financeReadKey('payment-draft'),
	now: Date.now,
	allowed: hasPermission,
	outstanding: studentId => readAllBilling({ studentId, due: 'outstanding' }),
	summary: (studentId, academicYearId) => financeQuery<StudentFinanceSummary>(getBrowserSchoolClient(), 'getStudentFinanceSummary', 'get-student-finance-summary', { studentId, academicYearId }),
	record: recordPaymentMutation,
});
