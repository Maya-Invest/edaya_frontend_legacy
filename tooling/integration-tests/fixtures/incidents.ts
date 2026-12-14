import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'
import { registerStudent } from './student'

const initial = 'Library book'
const revised = 'Library book returned'
const notes = 'Book received by the librarian'
const command = (page: Page, action: string) => page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith(`/commands/${action}`))

export async function reportIncident(page: Page, staff: string) {
  const student = await registerStudent(page, `${staff}/school/students`)
  const url = `${staff}/school/events`
  const form = page.getByTestId('form-modal')
  const submit = page.getByTestId('form-modal-submit')
  await page.goto(`${url}?modal=create`)
  await form.getByTestId('person-picker-trigger').click()
  await page.getByRole('option', { name: /Noa Diop/ }).click()
  await form.getByTestId('incident-title-input').fill(initial)
  await form.locator('textarea').first().fill('A borrowed book was left in the classroom.')
  const [recorded, linked] = await Promise.all([command(page, 'record-incident'), command(page, 'add-student-involvement'), submit.click()])
  expect(recorded.status()).toBe(200)
  expect(linked.status()).toBe(200)
  const { id } = recorded.request().postDataJSON()
  expect(linked.request().postDataJSON()).toMatchObject({ incidentId: id, studentId: student.id, role: 'subject' })
  await expect(form).toBeHidden()
  await expect(page).toHaveURL(current => !current.searchParams.has('modal'))
  const detail = `${url}/${id}`
  await page.goto(detail)
  await expect(page.getByRole('dialog').getByRole('heading', { name: initial, exact: true })).toBeVisible()
  await expect(page.getByRole('dialog').getByText('Noa Diop', { exact: true })).toBeVisible()
  checkpoint('incident-reported')
  return { detail, studentId: student.id }
}

export async function resolveIncident(page: Page, detail: string) {
  const form = page.getByTestId('form-modal')
  const submit = page.getByTestId('form-modal-submit')
  await page.goto(`${detail}?modal=edit`)
  await form.getByTestId('incident-title-input').fill(revised)
  const [saved] = await Promise.all([command(page, 'update-incident'), submit.click()])
  expect(saved.status()).toBe(200)
  checkpoint('incident-edited')
  await expect(form).toBeHidden()
  await expect(page).toHaveURL(current => !current.searchParams.has('modal'))
  await page.goto(`${detail}?modal=resolve`)
  await form.locator('textarea').last().fill(notes)
  const [resolved] = await Promise.all([command(page, 'resolve-incident-with-outcomes'), submit.click()])
  expect(resolved.status()).toBe(200)
  expect(resolved.request().postDataJSON()).toMatchObject({ resolutionNotes: notes })
  await expect(form).toBeHidden()
  await expect(page).toHaveURL(current => !current.searchParams.has('modal'))
  await page.reload()
  await expect(page.getByRole('dialog').getByRole('heading', { name: revised, exact: true })).toBeVisible()
  await expect(page.getByRole('dialog').getByText(/^(Resolved|Résolu)$/)).toBeVisible()
  checkpoint('incident-resolved')
}

export async function inspectIncident(page: Page, staff: string, studentId: string) {
  await page.goto(`${staff}/school/events`)
  const row = page.getByRole('button').filter({ hasText: revised })
  await expect(row).toContainText('Noa Diop')
  await expect(row).toContainText('Resolved')
  checkpoint('incident-list')
  await page.goto(`${staff}/school/students/${studentId}/incidents`)
  await expect(page.getByText(revised, { exact: true })).toBeVisible()
  checkpoint('incident-history')
}
