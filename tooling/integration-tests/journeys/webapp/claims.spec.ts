import { checkpoint } from '../../coverage/checkpoint'
import { expect, test } from '../../fixtures/browser'

test.use({ seed: 'claims' })

test('W31 invalid, expired, revoked and consumed links never submit a claim', async ({ scenario }) => {
  async function rejected(token: string) {
    const page = await scenario.open()
    await page.goto(`${scenario.staff}/invite/staff/link#token=fixture-claim-${token}`)
    await expect(page.getByRole('alert')).toContainText('invalid or has expired')
    await expect(page.getByRole('checkbox')).toHaveCount(0)
    await expect(page.locator('main a[href="/login"]')).toBeVisible()
  }
  await rejected('invalid')
  checkpoint('invalid-link')
  await rejected('expired')
  checkpoint('expired-link')
  await rejected('revoked')
  checkpoint('revoked-link')
  await rejected('already_accepted')
  checkpoint('consumed-link')
  const { calls } = await scenario.inspect()
  expect(calls.filter(call => call.endsWith('/invitation-claims/verify'))).toHaveLength(4)
  expect(calls.filter(call => call.endsWith('/invitation-claims/complete'))).toEqual([])
})

test('W32 mobile handoff and existing staff account choices', async ({ scenario }) => {
  const page = await scenario.open()
  await page.context().grantPermissions(['clipboard-write', 'clipboard-read'], { origin: scenario.staff })
  for (const role of ['teacher', 'guardian']) {
    const href = `${scenario.staff}/invite/${role}/link#token=fixture-claim-${role}`
    await page.goto(href.replace('#', '?b=1#'))
    const name = role === 'teacher' ? 'Open in the EDaya Prof app' : 'Open in the EDaya app'
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(page.locator('main form')).toHaveCount(0)
    await page.getByRole('button', { name: 'Copy link' }).click()
    await expect(page.getByRole('button', { name: 'Invitation link copied.' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(href)
  }
  checkpoint('mobile-handoff')
  await page.goto(`${scenario.staff}/invite/staff/link#token=fixture-claim-wrong`)
  await expect(page.getByRole('alert')).toContainText('different account')
  await expect(page.getByRole('button', { name: 'Close current session and continue' })).toBeEnabled()
  checkpoint('wrong-account')
  const existing = await scenario.open()
  await existing.goto(`${scenario.staff}/account_linking/staff/link?b=0&b=1#token=fixture-claim-existing`)
  await existing.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(existing.getByTestId('auth-identifier')).toBeVisible()
  expect((await scenario.inspect()).calls.filter(call => call.endsWith('/invitation-claims/complete'))).toEqual([])
  checkpoint('existing-account')
})
