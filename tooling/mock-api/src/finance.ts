import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { entities } from './entities'

type Input = Record<string, unknown>
type Pupil = Pick<Input, 'id' | 'firstName' | 'lastName'>
const ok = (body: unknown): Reply => ({ status: 200, body: structuredClone(body) })

// One predefined XOF charge, one targeted payment and the matching balanced report.
export function financeHandlers(scope: typeof fixture, roster: () => Pupil[]) {
  const { id: classId, schoolId, academicYearId } = scope.classes[0]!
  const currency = 'XOF'
  const year = { schoolId, academicYearId }
  const accountId = 'school-fees-account'
  const createdAt = '2026-12-13T12:00:00.000Z'
  let fee: Input | undefined
  let enrollment: Input | undefined
  let charge: Input | undefined
  let payment: Input | undefined
  function ensureCharge(studentId: unknown) {
    if (!charge || charge.studentId !== studentId)
      throw new Error('Expected the enrolled student and an existing charge')
    return charge
  }
  return (path: string, input: Input, yearHeader: string | null): Reply | undefined => {
    const yearOptional = path === '/core/commands/get-auto-billing-options' || path === '/core/queries/get-finance-reconciliation'
    if (yearHeader !== academicYearId && !(yearOptional && yearHeader === null))
      return
    if (fee && path === `/core/entities/catalog-services/${fee.id}`)
      return ok(fee)
    if (enrollment && path === `/core/entities/student-service-enrollments/${enrollment.id}`)
      return ok(enrollment)
    switch (path) {
      case '/core/commands/get-auto-billing-options': return ok({ canConfigureAutomatic: true, gradeLevels: [], placementStatuses: [] })
      case '/core/commands/get-fee-auto-billing': return ok({ runs: [] })
      case '/core/entities/catalog-services/list': return ok(entities(fee ? [fee] : [], input))
      case '/core/entities/student-service-enrollments/list': return ok(entities(enrollment ? [enrollment] : [], input))
      case '/core/entities/student-charges/list': return ok(entities(charge ? [charge] : [], input))
      case '/core/entities/student-year-accounts/list': return ok(entities(charge ? [{ id: accountId, ...year, currency, studentId: charge.studentId, availableBalance: 0 }] : [], input))
      case '/core/entities/payments/list': return ok(entities(payment ? [payment] : [], input))
      case '/core/commands/create-catalog-service': {
        if (input.academicYearId !== academicYearId || input.currency !== currency || input.defaultPrice !== 1000 || input.status !== 'active')
          throw new Error('Unexpected fee definition')
        if (fee && fee.id !== input.id)
          throw new Error('Expected one fee')
        fee ??= { ...input, ...year }
        return ok(fee)
      }
      case '/core/commands/enroll-student-in-service': {
        const pupil = roster().find(row => row.id === input.studentId)
        if (!fee || !pupil || input.catalogServiceId !== fee.id || (enrollment && enrollment.id !== input.id))
          throw new Error('Unexpected fee assignment')
        const { name, category, billingTerms, id: catalogServiceId } = fee
        enrollment ??= {
          ...year,
          ...input,
          status: 'active',
          acceptedTerms: { catalogServiceId, name, category, currency, price: 1000, billingKind: 'one_time', billingTerms },
        }
        charge ??= {
          ...year,
          id: input.id,
          accountId,
          enrollmentId: input.id,
          classId,
          catalogServiceId,
          label: name,
          studentId: pupil.id,
          studentName: `${pupil.firstName} ${pupil.lastName}`,
          currency,
          status: 'pending',
          createdAt,
          expectedAmount: 1000,
          netAmount: 1000,
          remaining: 1000,
          adjustmentAmount: 0,
          waiverAmount: 0,
          allocatedAmount: 0,
          overdue: 0,
          availableCredit: 0,
          dueDate: null,
          adjustmentReason: null,
          adjustedAt: null,
          adjustedById: null,
          waiverReason: null,
          waivedAt: null,
          waivedById: null,
          cancellationReason: null,
          cancelledAt: null,
          cancelledById: null,
          installments: [],
        }
        return ok(enrollment)
      }
      case '/core/queries/get-finance-overview':
      case '/core/queries/get-fee-finance-overview': {
        const received = payment ? 1000 : 0
        return ok({ ...year, scope: 'authorized', currency, received, refunded: 0, netCollected: received, outstanding: charge?.remaining ?? 0, overdue: 0, overdueStudents: 0, availableCredit: 0, studentsAssigned: charge ? 1 : 0, netBilled: charge ? 1000 : 0, applied: received })
      }
      case '/core/queries/get-finance-billing-page': {
        const rows = charge && (!input.studentId || charge.studentId === input.studentId) && (input.due !== 'outstanding' || !payment) ? [charge] : []
        return ok({ rows: rows.slice(Number(input.offset ?? 0)), total: rows.length })
      }
      case '/core/queries/get-finance-billing-detail': return ok(charge?.id === input.chargeId ? charge : null)
      case '/core/queries/get-student-finance-summary': {
        const row = !charge && roster().some(student => student.id === input.studentId) ? { remaining: 0 } : ensureCharge(input.studentId)
        return ok({ academicYearId, studentId: input.studentId, accountId, currency, available: { amount: 0, currency }, outstanding: { amount: row.remaining, currency }, overdue: { amount: 0, currency } })
      }
      case '/core/commands/record-payment': {
        const row = ensureCharge(input.studentId)
        const allocation = input.allocation as { mode: string, targets: Input[] }
        if (input.method !== 'cash' || input.amount !== 1000 || input.accountId !== accountId || input.academicYearId !== academicYearId || allocation.mode !== 'targeted' || allocation.targets.length !== 1 || allocation.targets[0]?.chargeId !== row.id || allocation.targets[0]?.amount !== 1000)
          throw new Error('Unexpected payment target')
        if (payment && (payment.id !== input.id || payment.paymentDate !== input.paymentDate))
          throw new Error('Duplicate payment')
        payment ??= { ...year, ...input, kind: 'receipt', status: 'recorded', classId, currency, createdAt, studentName: row.studentName, reference: input.reference ?? null, notes: input.notes ?? null, hasActiveAllocations: true, recordedById: null, reversedAt: null, reversedById: null, reversesPaymentId: null, reversedByPaymentId: null }
        Object.assign(row, { allocatedAmount: 1000, remaining: 0, status: 'paid' })
        return ok(payment)
      }
      case '/core/queries/get-finance-payments-page': {
        const rows = payment && (!input.studentId || payment.studentId === input.studentId) ? [payment] : []
        return ok({ rows: rows.slice(Number(input.offset ?? 0)), total: rows.length })
      }
      case '/core/queries/get-payment-settlement-history':
        if (input.accountId === accountId && charge) {
          const allocations = payment ? [{ id: 'allocation-1', chargeId: charge.id, amount: 1000, kind: 'settle', recordedAt: createdAt, causedByPaymentId: payment.id }] : []
          const payments = payment
            ? [{
                id: payment.id,
                amount: payment.amount,
                status: payment.status,
                kind: payment.kind,
                method: payment.method,
                paymentDate: payment.paymentDate,
                ...(payment.reference ? { reference: payment.reference } : {}),
              }]
            : []
          return ok({ accountId, studentId: charge.studentId, academicYearId, currency, payments, allocations })
        }
        break
      case '/core/queries/get-finance-reconciliation':
        if (input.schoolId !== schoolId || (input.academicYearId !== undefined && input.academicYearId !== academicYearId))
          return
        if (!charge && !payment)
          return ok({ schoolId, balanced: true, accounts: [], charges: [] })
        if (charge && payment) {
          const { studentId, id: chargeId } = charge
          return ok({ schoolId, balanced: true, accounts: [{ accountId, studentId, projectedAvailable: 0, entrySum: 0, difference: 0 }], charges: [{ chargeId, studentId, projectedAllocated: 1000, settlement: 1000, difference: 0 }] })
        }
        break
    }
  }
}
