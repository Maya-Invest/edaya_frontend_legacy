import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport, testClock } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classGroupId, classroom, schoolId } from './classroom'

const contract = createContract()
const origin = 'http://127.0.0.1:9999'
const create = '/core/commands/create-catalog-service'
const assign = '/core/commands/enroll-student-in-service'
const collect = '/core/commands/record-payment'
const detail = '/core/queries/get-finance-billing-detail'
const reconcile = '/core/queries/get-finance-reconciliation'
const academicYearId = '00000000-0000-4000-8000-000000000004'
const scope = { schoolId, academicYearId }

function billing() {
  const clock = testClock()
  const handle = classroom()
  const post = (path: string, input: object, status = 200) => {
    const check = contract('POST', new URL(path, origin), input)
    const response = handle(path, input)
    expect(response.status).toBe(status)
    check(status, response.body)
    return response.body
  }
  const studentId = clock.id()
  post('/core/commands/register-student', { id: studentId, requestId: studentId, schoolId, firstName: 'Noa', lastName: 'Diop' })
  post('/core/commands/enroll-student', { id: `enr-${studentId}`, studentId, classGroupId, createdAt: new Date(clock.now()).toISOString() })
  const fee = { id: 'svc-one', name: 'Materials 2026', defaultPrice: 1000, status: 'active' as const, category: 'materials' as const, academicYearId, currency: 'XOF', billingTerms: { kind: 'one_time' as const, installments: [] }, autoBilling: { mode: 'off' as const } }
  const enrollment = { id: 'enr-one', studentId, catalogServiceId: fee.id, dueDate: null }
  const charge = { ...scope, chargeId: enrollment.id }
  const payment = {
    id: 'pay-one',
    accountId: 'school-fees-account',
    studentId,
    academicYearId,
    amount: 1000,
    method: 'cash' as const,
    paymentDate: new Date(clock.now()).toISOString(),
    allocation: { mode: 'targeted' as const, targets: [{ chargeId: charge.chargeId, amount: 1000 }] },
  }
  return { post, fee, enrollment, charge, payment }
}

test('finance checks can reconcile the school before the academic year loads', () => {
  const handle = classroom(null)
  const check = contract('POST', new URL(reconcile, origin), { schoolId })
  const { status, body } = handle(reconcile, { schoolId })
  expect(status).toBe(200)
  check(status, body)
  expect(body).toEqual({ schoolId, balanced: true, accounts: [], charges: [] })
  expect(() => handle(reconcile, { schoolId: 'other' })).toThrow('Unhandled school operation')
  expect(() => handle(reconcile, { schoolId, academicYearId: 'other' })).toThrow('Unhandled school operation')
  expect(() => classroom('other')(reconcile, { schoolId })).toThrow('Unhandled school operation')
  expect(() => handle('/core/entities/payments/list', {})).toThrow('Unhandled school operation')
})

test('generated finance requests retain the academic year, bill, allocation target, account and reconciliation scope', async () => {
  const { post, fee, enrollment, charge, payment } = billing()
  const paths = [create, assign, detail, collect, detail, reconcile]
  const inputs = [fee, enrollment, charge, payment, charge, { schoolId }]
  const transport = recordingTransport(paths.map((path, i) => post(path, inputs[i]!)))
  const client = createSchoolClient(transport)
  expect(await client.commands.createCatalogService(fee)).toMatchObject(fee)
  expect(await client.commands.enrollStudentInService(enrollment)).toMatchObject(enrollment)
  expect(await client.queries.getFinanceBillingDetail(charge)).toMatchObject({ status: 'pending', remaining: 1000 })
  expect(await client.commands.recordPayment(payment)).toMatchObject({ id: payment.id, status: 'recorded', amount: 1000 })
  expect(await client.queries.getFinanceBillingDetail(charge)).toMatchObject({ status: 'paid', remaining: 0, allocatedAmount: 1000 })
  expect(await client.queries.getFinanceReconciliation({ schoolId })).toMatchObject({ balanced: true, charges: [{ difference: 0 }] })
  expect(transport.requests.map(({ method, path, body }) => ({ method, path, body }))).toEqual(
    paths.map((path, i) => ({ method: 'POST', path, body: inputs[i] })),
  )
})

test('a repeated payment retains one receipt and cannot settle a different student or another scenario', () => {
  const first = billing()
  const second = billing()
  for (const caseData of [first, second]) {
    caseData.post(create, caseData.fee)
    caseData.post(assign, caseData.enrollment)
  }
  const { post, payment, charge } = first
  expect(() => post(collect, { ...payment, studentId: 'other' })).toThrow('Expected the enrolled student')
  post(collect, payment)
  post(collect, payment)
  expect(() => post(collect, { ...payment, id: 'second' })).toThrow('Duplicate payment')
  expect(post('/core/queries/get-finance-payments-page', { ...scope, offset: 0, limit: 50 })).toMatchObject({ total: 1, rows: [{ id: payment.id }] })
  expect(post('/core/queries/get-payment-settlement-history', { accountId: payment.accountId })).toMatchObject({ allocations: [{ chargeId: charge.chargeId, kind: 'settle', causedByPaymentId: payment.id }] })
  expect(post('/core/queries/get-finance-billing-page', { ...scope, due: 'outstanding', offset: 0, limit: 50 })).toEqual({ rows: [], total: 0 })
  expect(second.post(detail, charge)).toMatchObject({ status: 'pending', remaining: 1000 })
})
