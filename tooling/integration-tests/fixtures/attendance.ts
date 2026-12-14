import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'

export async function openDailyRollCall(page: Page, staff: string, classId: string, id: string) {
  const form = page.getByTestId('form-modal')
  await page.goto(`${staff}/configuration/structure/classes/${classId}/profile?modal=edit`)
  const mode = form.getByRole('button', { name: /^(Attendance mode|Mode d.appel)$/ })
  await expect(mode).toContainText(/Per session|Par séance/)
  await page.waitForLoadState('networkidle')
  await mode.click()
  await page.getByRole('option', { name: /^(Daily roll call|Appel quotidien)$/ }).click()
  await expect(mode).toContainText(/Daily roll call|Appel quotidien/)
  const [saved] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/update-class-group-configuration') && res.request().method() === 'POST'),
    form.getByTestId('form-modal-submit').click(),
  ])
  expect(saved.status()).toBe(200)
  expect(saved.request().postDataJSON()).toMatchObject({ classGroupId: classId, attendanceMode: 'daily' })
  await expect(form).toBeHidden()
  await page.goto(`${staff}/classes/${classId}/attendance`)
  await page.getByRole('button', { name: /^(More actions|Plus d’actions)$/ }).click()
  await page.getByRole('menuitem', { name: /^(New roll call|Nouvel appel)$/ }).click()
  await expect(page).toHaveURL(/task=attendance-roll-call/)
  const mark = page.locator(`#roll-call-${id}`)
  await expect(mark).toBeVisible()
  await expect(form.getByTestId('form-modal-submit')).toBeDisabled()
  await mark.click()
  await page.getByRole('option', { name: 'Absent', exact: true }).click()
  await expect(form.getByTestId('form-modal-submit')).toBeEnabled()
  checkpoint('attendance-editor')
}
