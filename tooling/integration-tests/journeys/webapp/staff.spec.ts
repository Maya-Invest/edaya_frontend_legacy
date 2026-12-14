import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'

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
  await profile.getByRole('button', { name: /se déconnecter|sign out/i }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.goto(`${scenario.staff}/dashboard`)
  await expect(page).toHaveURL(/\/login/)
  await expect(page.locator('[data-testid="auth-identifier"]:visible')).toBeVisible()
  checkpoint('session-ended')
  await page.goto(`${scenario.staff}/invite`)
  await expect(page.getByRole('heading', { name: 'Join your school on EDaya' })).toBeVisible()
  await expect(page.getByText(/Open the invitation link from your email/)).toBeVisible()
  await page.locator('main a[href="/login"]').click()
  await expect(page).toHaveURL(/\/login/)
  checkpoint('invite-landing')
})
