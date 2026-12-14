import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'

export async function assignTeacher(page: Page, directory: string) {
  await page.goto(`${directory}?modal=create`)
  const form = page.getByTestId('form-modal')
  await expect(form).toBeVisible()
  await expect(page).toHaveURL(`${directory}?modal=create`)
  // The dialog focuses the identifier after mounting. Wait before entering names.
  await expect(form.locator('input:visible').first()).toBeFocused()
  checkpoint('teacher-create-dialog')
  const firstName = form.getByLabel(/^(First name|Prénom)$/)
  const lastName = form.getByLabel(/^(Last name|Nom)$/)
  await firstName.fill('Nina')
  await lastName.fill('Sow')
  await expect(firstName).toHaveValue('Nina')
  await expect(lastName).toHaveValue('Sow')
  const [created] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/register-teacher') && res.request().method() === 'POST', { timeout: 6500 }),
    form.getByTestId('form-modal-submit').click(),
  ])
  expect(created.status()).toBe(200)
  const teacher = created.request().postDataJSON()
  expect(teacher).toMatchObject({ firstName: 'Nina', lastName: 'Sow', requestId: teacher.id })
  await expect(form).toBeHidden()
  checkpoint('teacher-registered')
  const tabs = page.getByTestId('drawer-tab-bar')
  await tabs.getByRole('link', { name: /^(Assignments|Affectations)$/ }).click()
  await page.getByRole('button', { name: /^(Add assignment|Ajouter une affectation)$/ }).click()
  await form.getByLabel(/^(Assignment type|Type d’affectation)$/).click()
  await page.getByRole('option', { name: /^(Homeroom teacher|Professeur principal)$/ }).click()
  await form.getByLabel(/^(Class|Classe)$/).click()
  await page.getByRole('option', { name: /6/ }).first().click()
  const [saved] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/assign-teacher') && res.request().method() === 'POST', { timeout: 6500 }),
    form.getByTestId('form-modal-submit').click(),
  ])
  expect(saved.status()).toBe(200)
  const assignment = saved.request().postDataJSON()
  expect(assignment).toMatchObject({ kind: 'homeroom', teacherId: teacher.id })
  expect(assignment).not.toHaveProperty('createdAt')
  expect(assignment).not.toHaveProperty('updatedAt')
  await expect(form).toBeHidden()
  // Closing the dialog and replacing the assignment URL are separate operations.
  const savedTab = (url: URL) => url.pathname.endsWith(`/${teacher.id}/assignments`) && !url.searchParams.has('modal')
  await expect(page).toHaveURL(savedTab)
  await page.reload()
  await expect(page).toHaveURL(savedTab)
  await expect(form).toBeHidden()
  await expect(page.getByTestId('teacher-assignments-homeroom')).toContainText(/6/)
  return tabs
}
