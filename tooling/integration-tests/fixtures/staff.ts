import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'

export async function inviteColleague(page: Page, site: string, retryCatalog = false) {
  const email = 'colleague@edaya.test'
  await page.goto(`${site}/school/staff?modal=create`)
  const form = page.getByTestId('form-modal')
  const profile = form.locator('[data-select-field]:has(select[data-control-target]) button[aria-haspopup="listbox"]')
  if (retryCatalog) {
    await expect(form.getByRole('alert')).toBeVisible()
    await expect(profile).toBeDisabled()
    await form.getByRole('button', { name: /try again/i }).click()
  }
  await profile.click()
  await page.getByRole('option', { name: 'Read-only roster', exact: true }).click()
  await form.getByRole('textbox', { name: /^(First name|Prénom)$/ }).fill('Awa')
  await form.getByRole('textbox', { name: /^(Last name|Nom)$/ }).fill('Ba')
  await form.locator('input[type=email]').fill(email)
  await form.locator('#staff-send-invite').check()
  const [registration, assignment] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/register-staff-member') && res.request().method() === 'POST', { timeout: 6500 }),
    page.waitForResponse(res => res.url().endsWith('/apply-staff-permission-profile') && res.request().method() === 'POST', { timeout: 6500 }),
    form.getByTestId('form-modal-submit').click(),
  ])
  expect(registration.status()).toBe(200)
  expect(assignment.status()).toBe(200)
  const { id } = await registration.json()
  expect(registration.request().postDataJSON()).toMatchObject({ id, requestId: id, email, sendAccountInvitation: true })
  expect(assignment.request().postDataJSON()).toMatchObject({ staffId: id, profileId: 'directory' })
  await expect(form).toBeHidden()
  checkpoint('staff-registered')
  await page.getByTestId('drawer-tab-bar').locator('a[href$="/permissions"]').click()
  await expect(page.getByTestId('staff-additional-permissions')).toBeVisible()
  await expect(page).toHaveURL(/\/permissions/)
  await page.reload()
  await expect(page.getByTestId('staff-additional-permissions')).toBeVisible()
  await expect(page.getByText('Read-only roster', { exact: true }).first()).toBeVisible()
  checkpoint('staff-profile')

  return email
}
