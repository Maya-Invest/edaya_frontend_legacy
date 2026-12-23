import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'
import { registerStudent } from './student'

const feeName = 'Materials 2026'
const student = 'Noa Diop'
export async function invoice(page: Page, staff: string) {
  const { id: studentId } = await registerStudent(page, `${staff}/school/students`)
  const command = (name: string) => page.waitForResponse(res =>
    res.url().endsWith(`/commands/${name}`) && res.request().method() === 'POST', { timeout: 6500 })
  const form = page.getByTestId('form-modal')
  const submit = form.getByTestId('form-modal-submit')
  const finance = `${staff}/finance`
  await page.goto(`${finance}/fees?modal=create`)
  const name = form.locator('#fee-create-name')
  const amount = form.locator('#fee-create-amount')
  await expect(name).toBeFocused()
  await name.fill(feeName)
  await amount.fill('1000')
  await expect(name).toHaveValue(feeName)
  await expect(amount).toHaveValue('1000')
  const [created] = await Promise.all([command('create-catalog-service'), submit.click()])
  expect(created.status()).toBe(200)
  const fee = created.request().postDataJSON()
  expect(fee).toMatchObject({ name: feeName, defaultPrice: 1000, currency: 'XOF', status: 'active' })
  await expect(form).toBeHidden()
  await expect(page.getByText(feeName, { exact: true }).first()).toBeVisible()

  await page.goto(`${finance}/billing?modal=assign-fee`)
  await form.getByTestId('person-picker-trigger').click()
  await page.getByRole('option', { name: /Noa Diop/ }).click()
  await expect(submit).toBeEnabled()
  const [assigned] = await Promise.all([command('enroll-student-in-service'), submit.click()])
  expect(assigned.status()).toBe(200)
  const enrollment = assigned.request().postDataJSON()
  expect(enrollment).toMatchObject({ studentId, catalogServiceId: fee.id })
  await expect(form).toBeHidden()
  const chargeId = enrollment.id
  await page.goto(`${finance}/billing/${chargeId}?modal=payment`)
  await expect(form).toContainText(student)
  await expect(form).toContainText(feeName)
  await expect(form.locator('input[id$="-amount"]')).toHaveValue('1000')
  await expect(submit).toBeEnabled()
  checkpoint('student-invoiced')
  return { studentId, chargeId, command, finance, form, submit }
}

export async function collect(page: Page, draft: Awaited<ReturnType<typeof invoice>>) {
  const { chargeId, studentId, command, finance, form, submit } = draft
  const [paid] = await Promise.all([command('record-payment'), submit.click()])
  expect(paid.status()).toBe(200)
  const payment = paid.request().postDataJSON()
  expect(payment).toMatchObject({ studentId, accountId: 'school-fees-account', amount: 1000, method: 'cash', allocation: { mode: 'targeted', targets: [{ chargeId, amount: 1000 }] } })
  await expect(form).toBeHidden()
  await page.reload()
  await expect(page.getByText(/^(paid|payé|payée)$/i).first()).toBeVisible()
  await page.goto(`${finance}/payment`)
  await expect(page.getByText(student, { exact: true }).first()).toBeVisible()
  const [response] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/queries/get-finance-reconciliation') && res.request().method() === 'POST', { timeout: 6500 }),
    page.goto(`${finance}/reconciliation`),
  ])
  expect(response.status()).toBe(200)
  await expect(page).toHaveURL(url => url.pathname === '/configuration/tools/finance-checks')
  expect(await response.json()).toMatchObject({
    balanced: true,
    accounts: [{ studentId, accountId: payment.accountId, difference: 0 }],
    charges: [{ studentId, chargeId, difference: 0, settlement: 1000 }],
  })
  await expect(page.getByText(/^(équilibré|balanced)$/i)).toBeVisible()
  await expect(page.getByText(/aucun écart de réconciliation|no reconciliation differences/i)).toBeVisible()
  checkpoint('payment-reconciled')
}
