import type { Page } from 'playwright/test'
import { checkpoint } from '../../coverage/checkpoint'
import { expect, operator, test } from '../../fixtures/browser'

async function save(page: Page, reason: string) {
  await page.getByLabel('Reason for the change').fill(reason)
  const response = page.waitForResponse(r => r.url().endsWith('/core/platform/settings/update'))
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes', exact: true }).click()
  return (await response).status()
}

test('A05 concurrent policy change preserves a conflicted draft and permits recovery', async ({ scenario }) => {
  const page = await operator(scenario, '/settings')
  const edit = page.getByRole('button', { name: 'Edit Invitation delivery', exact: true })
  const field = page.getByLabel('Allow invitation sending', { exact: true })
  await edit.click()
  await field.uncheck()
  const other = await operator(scenario, '/settings')
  await other.getByRole('button', { name: 'Edit School creation', exact: true }).click()
  await other.getByLabel('School creation invitation validity (days)').fill('8')
  expect(await save(other, 'Change validity')).toBe(200)
  expect(await save(page, 'Pause delivery')).toBe(409)
  await expect(page.getByRole('alert')).toContainText('Settings changed since you opened this page.')
  await expect(field).not.toBeChecked()
  await expect(page.getByLabel('Reason for the change')).toHaveValue('Pause delivery')
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.reload()
  await edit.click()
  await field.uncheck()
  expect(await save(page, 'Pause after reload')).toBe(200)
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.reload()
  await edit.click()
  await expect(field).not.toBeChecked()
  checkpoint('policy-recovered')
})

test('A10 account theme and platform access survive stale API preferences', async ({ scenario }) => {
  const page = await operator(scenario, '/account')
  await expect(page.getByText('Authenticator enabled', { exact: true })).toBeVisible()
  const theme = page.getByRole('combobox', { name: 'Color mode', exact: true })
  await theme.selectOption('dark')
  await page.reload()
  await expect(theme).toHaveValue('dark')
  await page.evaluate(() => {
    localStorage.setItem('edaya:api-target', 'rust')
    localStorage.setItem('edaya:production-invitation-backend', '1')
  })
  await page.goto(`${scenario.admin}/account?b=1`)
  await expect(page.getByText('Authenticator enabled', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /API settings/ })).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('edaya:api-target'))).toBeNull()
  await page.reload()
  await expect(page.getByText('Authenticator enabled', { exact: true })).toBeVisible()
  await expect(theme).toHaveValue('dark')
  await expect(page).toHaveURL(`${scenario.admin}/account?b=1`)
})
