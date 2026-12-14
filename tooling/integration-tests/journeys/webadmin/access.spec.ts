import { checkpoint } from '../../coverage/checkpoint'
import { authenticate, expect, operator, test } from '../../fixtures/browser'

test('A02 a newly granted operator loses access after deactivation', async ({ scenario }) => {
  const page = await operator(scenario, '/users')
  const email = 'reader@edaya.test'
  await page.getByRole('button', { name: 'Add operator' }).click()
  await page.getByLabel('Verified account email').fill(email)
  await page.getByLabel('Inspect notification deliveries', { exact: true }).check()
  const save = page.getByRole('button', { name: 'Save access' })
  await save.click()
  const detail = page.getByRole('button', { name: `View ${email}` })
  await detail.click()
  await expect(page.getByRole('dialog')).toContainText('Inspect notification deliveries')
  await page.keyboard.press('Escape')
  await expect(detail).toBeFocused()
  const limited = await operator(scenario, '/operations', email)
  await expect(limited.getByRole('link', { name: 'Operators', exact: true })).toHaveCount(0)
  await expect(limited.getByText(/Notification delivery history/)).toBeVisible()
  checkpoint('operator-created')
  await page.getByRole('button', { name: 'Edit access' }).click()
  await page.getByLabel('Active operator').uncheck()
  await page.getByLabel('Reason', { exact: true }).fill('End temporary access')
  await save.click()
  await expect(page.getByRole('cell', { name: 'Inactive' })).toBeVisible()
  await limited.reload()
  await expect(limited.getByRole('heading', { name: 'Platform access required' })).toBeVisible()
  await expect(limited.getByText(/Notification delivery history/)).toHaveCount(0)
  checkpoint('operator-deactivated')
})

test.describe('operator MFA', () => {
  test.use({ seed: 'mfa' })
  test('A09 enroll, sign out, recover, replace the factor and sign out again', async ({ scenario }) => {
    const page = await scenario.open()
    await page.goto(`${scenario.admin}/login`)
    const next = page.getByRole('button', { name: 'Continue', exact: true })
    let recovery = ''
    for (const recovering of [false, true]) {
      await authenticate(page)
      if (recovering) {
        await page.getByRole('button', { name: 'Use a recovery code' }).click()
        await page.getByLabel('Recovery code', { exact: true }).fill(recovery)
        await next.click()
      }
      await expect(page.getByTestId('one-time-secret')).toBeVisible()
      await page.getByLabel('Verification code', { exact: true }).fill('271828')
      await next.click()
      await expect(page.getByRole('heading', { name: 'Save your recovery codes' })).toBeVisible()
      const nextCode = await page.locator('li code').first().textContent() ?? ''
      expect(Boolean(nextCode && nextCode !== recovery)).toBe(true)
      recovery = nextCode
      await page.getByRole('button', { name: 'I saved my codes' }).click()
      await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Sign out', exact: true }).click()
      await expect(page).toHaveURL(/\/login/)
      await expect(page.getByTestId('one-time-secret')).toHaveCount(0)
    }
    checkpoint('mfa-recovered')
  })
})
