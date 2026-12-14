import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'

export async function registerGuardian(page: Page, directory: string) {
  const email = 'mariam.diop@edaya.test'
  await page.goto(`${directory}?modal=create`)
  const form = page.getByTestId('form-modal')
  await expect(form).toBeVisible()
  await expect(page).toHaveURL(`${directory}?modal=create`)
  checkpoint('guardian-create-dialog')
  await form.getByLabel(/^(First name|Prénom)$/).fill('Mariam')
  await form.getByLabel(/^(Last name|Nom)$/).fill('Diop')
  await form.locator('input[type=email]').fill(email)
  await expect(form.locator('#guardian-send-invite')).toBeChecked()
  await form.locator('#guardian-send-invite').click()
  const [created] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/register-guardian') && res.request().method() === 'POST', { timeout: 6500 }),
    form.getByTestId('form-modal-submit').click(),
  ])
  expect(created.status()).toBe(200)
  const guardian = created.request().postDataJSON()
  expect(guardian).toMatchObject({ firstName: 'Mariam', lastName: 'Diop', email, sendAccountInvitation: false })
  await expect(form).toBeHidden()
  const account = page.getByTestId('account-linking')
  await expect(account).toBeVisible()
  checkpoint('guardian-registered')
  return { guardianId: String(guardian.id), email, account }
}
