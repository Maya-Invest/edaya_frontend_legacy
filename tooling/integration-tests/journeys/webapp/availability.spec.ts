import type { Scenario } from '../../fixtures/browser'
import { checkpoint } from '../../coverage/checkpoint'
import { expect, test } from '../../fixtures/browser'

async function checkDiscovery(scenario: Scenario, mode: 'enabled' | 'disabled' | 'failed') {
  for (const locale of ['en', 'fr'] as const) {
    const page = await scenario.open(locale)
    const starts = async () => (await scenario.inspect()).calls.filter(call => call === 'POST /auth/edaya/otp/start').length
    const before = await starts()
    const discovery = page.waitForResponse(r => r.request().method() === 'GET' && r.url().endsWith('/auth/edaya/methods'))
    await page.goto(`${scenario.staff}/login`)
    expect((await discovery).status()).toBe(mode === 'failed' ? 503 : 200)
    const panel = page.locator('section[aria-labelledby="signin-title"]').getByTestId('auth-panel')
    const identifier = panel.getByTestId('auth-identifier')
    const enabled = mode === 'enabled'
    const labels = enabled ? ['Email or phone number', 'E-mail ou numéro de téléphone'] : ['Work email', 'E-mail professionnel']
    await expect(panel.getByText(labels[locale === 'en' ? 0 : 1]!, { exact: true })).toBeVisible()
    await identifier.fill('+2250712345678')
    await panel.getByTestId('auth-submit').click()
    if (!enabled) {
      const unavailable = locale === 'en'
        ? 'Phone verification is temporarily unavailable. Use email.'
        : 'La vérification par téléphone est temporairement indisponible. Utilisez une adresse e-mail.'
      await expect(panel.getByRole('alert')).toContainText(unavailable)
      expect(await starts()).toBe(before)
      await expect(panel.getByText(/Include \+225|Incluez \+225/)).toHaveCount(0)
      await identifier.fill('fixture@example.com')
      await panel.getByTestId('auth-submit').click()
    }
    await expect(panel.getByRole('alert')).toContainText('Fixture rejected')
    expect(await starts()).toBe(before + 1)
  }
}

test.describe('enabled', () => {
  test.use({ seed: 'empty' })
  test('W21 Localized phone authentication with discovery enabled', async ({ scenario }) => {
    await checkDiscovery(scenario, 'enabled')
    checkpoint('en.enabled')
    checkpoint('fr.enabled')
  })
})

test.describe('disabled', () => {
  test.use({ seed: 'email-only' })
  test('W22 Localized phone authentication with discovery disabled', async ({ scenario }) => {
    await checkDiscovery(scenario, 'disabled')
    checkpoint('en.disabled')
    checkpoint('fr.disabled')
  })
})

test.describe('failed', () => {
  test.use({ seed: 'discovery-error' })
  test('W23 Localized phone authentication with discovery failed', async ({ scenario }) => {
    await checkDiscovery(scenario, 'failed')
    checkpoint('en.failed')
    checkpoint('fr.failed')
  })
})

test.describe('offline', () => {
  test.use({ seed: 'offline' })
  test('W33 a failed health check disables login and shows the connection banner', async ({ scenario }) => {
    const page = await scenario.open()
    await page.goto(`${scenario.staff}/login`)
    await expect(page.getByText(/API unavailable/i).first()).toBeVisible()
    await expect(page.locator('[data-testid="auth-submit"]:visible')).toBeDisabled()
    expect((await scenario.inspect()).calls).toContain('GET /reference')
    checkpoint('offline-banner')
  })
})
