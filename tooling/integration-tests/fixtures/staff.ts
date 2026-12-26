import type { Page } from 'playwright/test'
import type { Scenario } from './browser'
import { checkpoint } from '../coverage/checkpoint'
import { expect, scenarioDate } from './browser'

export const seededRoster = '/classes/00000000-0000-4000-8000-000000000020/students'

// Share cookies with the signed-in window, without inheriting its session storage.
export async function openStaffTab(page: Page, url: string) {
  const tab = await page.context().newPage()
  await tab.clock.setFixedTime(scenarioDate)
  await tab.goto(url)
  return tab
}

export async function expectLoginReady(page: Page) {
  await expect(page).toHaveURL(url => url.pathname === '/login')
  // Leaving before method discovery finishes can abort it and trigger the fallback health check.
  await expect(page.locator('[data-testid="auth-submit"]:visible')).toBeEnabled()
}

export async function signIn(scenario: Scenario, email: string) {
  const page = await scenario.open()
  await page.goto(`${scenario.staff}/login`)
  await page.locator('[data-testid="auth-identifier"]:visible').fill(email)
  await page.locator('[data-testid="auth-submit"]:visible').click()
  await page.getByTestId('auth-test-reveal').click()
  await page.getByTestId('auth-test-entered').waitFor()
  await page.locator('[data-testid="auth-submit"]:visible').click()
  return page
}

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
