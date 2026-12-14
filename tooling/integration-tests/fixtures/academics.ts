import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'

export async function openAssessment(page: Page, workspace: string) {
  await page.goto(`${workspace}/evaluations`)
  await page.getByRole('button', { name: /^(More actions|Plus d’actions)$/ }).click()
  await page.getByRole('menuitem', { name: /^(Add evaluation|Ajouter une évaluation)$/ }).click()
}

export async function offerGeometry(page: Page, workspace: string) {
  await page.goto(`${workspace}/teaching`)
  const [offered] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/commands/set-class-subject-offered') && res.request().method() === 'POST', { timeout: 6500 }),
    page.getByText(/(?:offered in class|proposée en classe):\s*(?:off|non|no)/i).first().click(),
  ])
  expect(offered.status()).toBe(200)
  expect(offered.request().postDataJSON()).toEqual({ classSubjectId: 'geometry-6', expectedParticipationRevision: 1, isOffered: true })
  await expect(page.getByText(/(?:offered in class|proposée en classe):\s*(?:on|oui|yes)/i).first()).toBeVisible()
  await page.reload()
  await expect(page.getByText(/(?:offered in class|proposée en classe):\s*(?:on|oui|yes)/i).first()).toBeVisible()
  checkpoint('subject-offered')
}

export async function createQuiz(page: Page, workspace: string, groupId: string) {
  const form = page.getByTestId('form-modal')
  const submit = form.getByTestId('form-modal-submit')
  const command = (name: string) => page.waitForResponse(res => res.url().endsWith(`/commands/${name}`) && res.request().method() === 'POST', { timeout: 6500 })
  await offerGeometry(page, workspace)
  await openAssessment(page, workspace)
  await form.getByTestId('assessment-subject-select').click()
  await page.getByTestId('assessment-subject-geometry-6').click()
  await expect(page.getByRole('listbox')).toBeHidden()
  await form.locator('input[type="date"]:not([aria-hidden="true"]), input[data-date-input]').first().fill('2026-12-14')
  const title = 'Angles and polygons'
  await form.locator('input:not([type]), input[type="text"]:not([data-date-input])').first().fill(title)
  const [created] = await Promise.all([command('create-assessment'), submit.click()])
  expect(created.status()).toBe(200)
  expect(created.request().postDataJSON()).toMatchObject({ classGroupId: groupId, classSubjectId: 'geometry-6', title, kind: 'quiz', periodId: '00000000-0000-4000-8000-000000000005' })
  await expect(form).toBeHidden()
  await page.goto(`${workspace}/evaluations`)
  await page.reload()
  await expect(page.getByText(title, { exact: true }).first()).toBeVisible()
  checkpoint('assessment-created')
  return String(created.request().postDataJSON().id)
}
