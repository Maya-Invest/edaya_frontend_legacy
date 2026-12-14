import { checkpoint } from '../../coverage/checkpoint'
import { expect, invite, operator, test } from '../../fixtures/browser'

test('A01 operator admission and overview', async ({ scenario }) => {
  const page = await operator(scenario, '/')
  await expect(page.getByRole('heading', { name: 'Platform usage' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()
  expect((await scenario.inspect()).calls).not.toContain('GET /core/authorization/profiles')
})

test('A04 issue, inspect and revoke an invitation', async ({ scenario }) => {
  const page = await operator(scenario)
  await page.getByRole('link', { name: 'Creation invitations', exact: true }).click()
  await invite(page)
  await expect(page.getByRole('cell', { name: 'invited-school-owner@edaya.test' })).toBeVisible()
  await expect(page.locator('a[href*="token="]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Revoke', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByText('Revoked', { exact: true }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByText('Revoked', { exact: true }).first()).toBeVisible()
  expect((await scenario.inspect()).mailbox).toBe('')
  checkpoint('invitation-revoked')
})
