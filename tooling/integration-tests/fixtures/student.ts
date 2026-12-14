import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'

export async function registerStudent(page: Page, directory: string, firstName = 'Noa') {
  await page.goto(`${directory}?modal=create`)
  const form = page.getByTestId('form-modal')
  await expect(form).toBeVisible()
  await expect(page).toHaveURL(`${directory}?modal=create`)
  if (new URL(directory).pathname.startsWith('/classes/'))
    checkpoint('class-student-create-dialog')
  else
    checkpoint('student-create-dialog')
  const group = form.getByLabel(/^(Class|Classe)$/)
  const className = /^6(?:ème|th) 1/
  await group.click()
  await page.getByRole('option', { name: className }).click()
  await expect(page.getByRole('listbox')).toBeHidden()
  await expect(group).toContainText(className)
  const given = form.getByLabel(/^(First name|Prénom)$/)
  const family = form.getByLabel(/^(Last name|Nom)$/)
  await given.fill(firstName)
  await family.fill('Diop')
  await expect(given).toHaveValue(firstName)
  await expect(family).toHaveValue('Diop')
  await expect(form.locator('#student-send-invite')).toHaveCount(0)
  const [created, enrolled] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/register-student') && res.request().method() === 'POST', { timeout: 6500 }),
    page.waitForResponse(res => res.url().endsWith('/enroll-student') && res.request().method() === 'POST', { timeout: 6500 }),
    form.getByTestId('form-modal-submit').click(),
  ])
  expect(created.status()).toBe(200)
  expect(enrolled.status()).toBe(200)
  const student = created.request().postDataJSON()
  expect(student).toMatchObject({ firstName, lastName: 'Diop', requestId: student.id })
  expect(student).not.toHaveProperty('inviteEmail')
  expect(student).not.toHaveProperty('sendAccountInvitation')
  const enrollment = enrolled.request().postDataJSON()
  expect(enrollment.studentId).toBe(student.id)
  await expect(form).toBeHidden()
  checkpoint('student-registered')
  return { id: String(student.id), classId: String(enrollment.classGroupId) }
}
