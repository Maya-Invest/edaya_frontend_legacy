import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'
import { expectLoginReady, seededRoster } from '../../fixtures/staff'

test.use({ seed: 'staff' })
test('W01 staff authentication, academic workspace and sign-out', async ({ scenario }) => {
  const page = await owner(scenario)
  await page.goto(`${scenario.staff}/dashboard?modal=account-profile`)
  const profile = page.getByTestId('account-profile-dialog')
  const security = profile.getByRole('tab', { name: /^(sécurité|security)$/i })
  // Tab activation is local. Wait for the panel itself before signing out.
  await security.click({ noWaitAfter: true })
  await expect(security).toHaveAttribute('aria-selected', 'true')
  await expect(profile.getByTestId('account-identifier').first()).toBeVisible()
  checkpoint('account-deep-link')
  await profile.getByRole('button', { name: /se déconnecter|sign out/i }).click()
  await expectLoginReady(page)
  await page.goto(`${scenario.staff}/dashboard`)
  await expectLoginReady(page)
  await expect(page.locator('[data-testid="auth-identifier"]:visible')).toBeVisible()
  checkpoint('session-ended')
  await page.goto(`${scenario.staff}/invite`)
  await expect(page.getByRole('heading', { name: 'Join your school on EDaya' })).toBeVisible()
  await expect(page.getByText(/Open the invitation link from your email/)).toBeVisible()
  await page.locator('main a[href="/login"]').click()
  await expectLoginReady(page)
  checkpoint('invite-landing')
})

test('W34 school owner restores access after logout and a new sign-in', async ({ scenario }) => {
  const page = await owner(scenario)
  await page.goto(`${scenario.staff}/account/security`)
  await expect(page.getByTestId('account-identifier').first()).toBeVisible()
  await expect(page.getByTestId('authenticator-state')).toBeVisible()
  checkpoint('account-security')
  await page.goto(`${scenario.staff}/dashboard?modal=account-profile`)
  await page.getByRole('tab', { name: 'Security', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /sign out/i }).click()
  await expectLoginReady(page)
  // An anonymous visit must not queue the class for the next manual sign-in.
  await page.goto(`${scenario.staff}${seededRoster}?q=Noa`)
  await expectLoginReady(page)
  await page.locator('[data-testid="auth-identifier"]:visible').fill('invited-school-owner@edaya.test')
  await page.locator('[data-testid="auth-submit"]:visible').click()
  await page.getByTestId('auth-test-reveal').click()
  await page.getByTestId('auth-test-entered').waitFor()
  await page.locator('[data-testid="auth-submit"]:visible').click()
  await expect(page.locator('#school-health-title')).toBeVisible()
  await page.reload()
  await expect(page.locator('#school-health-title')).toBeVisible()
  checkpoint('owner-relogin')
})

test('W37 switch languages on entry, then follow the dashboard student card', async ({ scenario }) => {
  const page = await scenario.open()
  await page.goto(`${scenario.staff}/login`)
  for (const locale of ['fr', 'en']) {
    await page.locator('[data-testid="language-selector"]:visible').first().click()
    await page.getByTestId(`language-option-${locale}`).click()
    const label = locale === 'fr' ? 'E-mail ou numéro de téléphone' : 'Email or phone number'
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible()
  }
  checkpoint('locale-switch')
  const dashboard = await owner(scenario)
  await dashboard.locator('main a[href="/school/students"]:visible').first().click()
  await expect(dashboard).toHaveURL(/\/school\/students$/)
  await expect(dashboard.locator('main')).toContainText(/school roster/i)
  checkpoint('dashboard-students')
})
