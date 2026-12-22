import type { Page } from 'playwright/test'
import { expect, operator, owner, test } from '../../fixtures/browser'

test.use({ seed: 'staff' })

async function save(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: /save|enregistrer/i }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

test('X02 suspension restricts the workspace to support and reactivation restores it', async ({ scenario }) => {
  const admin = await operator(scenario)
  const staff = await owner(scenario)
  const school = admin.getByRole('row').filter({ hasText: 'Invited browser school' })
  async function setAccess(enabled: boolean) {
    await school.getByRole('button', { name: 'Manage access' }).click()
    await admin.getByLabel('School access active').setChecked(enabled)
    await admin.getByLabel('Reason', { exact: true }).fill('Access review')
    await admin.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click()
    await expect(school.getByText(enabled ? 'Active' : 'Suspended', { exact: true })).toBeVisible()
  }
  await setAccess(false)
  await staff.goto(`${scenario.staff}/support`)
  await expect(staff.getByText(/School access is suspended|L’accès à l’école est suspendu/)).toBeVisible()
  await expect(staff.getByRole('button', { name: 'Edit preferences' })).toHaveCount(0)
  await setAccess(true)
  await staff.goto(`${scenario.staff}/school/administration`)
  await expect(staff.getByRole('button', { name: 'Edit preferences' })).toBeVisible()
})

test('X03 effective platform policy takes precedence over a saved school preference', async ({ scenario }) => {
  const admin = await operator(scenario, '/settings')
  const staff = await owner(scenario)
  await staff.getByRole('button', { name: 'Configuration', exact: true }).click()
  await staff.getByRole('link', { name: 'School preferences', exact: true }).click()
  const setting = staff.getByText('Automatic account invitations', { exact: true }).locator('+ dd')
  await expect(setting).toHaveText('Enabled')
  await admin.getByRole('button', { name: 'Edit Invitation delivery' }).click()
  await admin.getByLabel('Allow invitation sending', { exact: true }).uncheck()
  await admin.getByLabel('Reason for the change').fill('Pause delivery')
  await save(admin)
  await staff.reload()
  await expect(setting).toHaveText('Disabled')
  await staff.getByRole('button', { name: 'Edit preferences' }).click()
  await staff.getByRole('dialog').locator('select').first().selectOption('true')
  await save(staff)
  await staff.reload()
  await expect(setting).toHaveText('Disabled')
  await staff.getByRole('button', { name: 'Edit preferences' }).click()
  await expect(staff.getByRole('dialog').locator('select').first()).toHaveValue('true')
})

test('X05 transfer ownership, accept in another context and check both owners', async ({ scenario }) => {
  const from = await owner(scenario)
  const ownership = `${scenario.staff}/account/school-ownership`
  await from.getByTestId('user-menu').click()
  await from.getByTestId('user-menu-ownership').click()
  await expect(from).toHaveURL(ownership)
  await from.getByRole('button', { name: 'Invite a new owner' }).click()
  await from.getByLabel('New owner email').fill('next-owner@edaya.test')
  await from.getByLabel('Keep my staff membership after transfer').check()
  await save(from)
  await expect(from.getByText('next-owner@edaya.test')).toBeVisible()
  const to = await scenario.open()
  const { mailbox } = await scenario.inspect()
  await to.goto(`${scenario.staff}/invite/school-ownership/link#token=${encodeURIComponent(mailbox)}`)
  await to.getByRole('checkbox').first().check()
  await to.getByRole('button', { name: /create account and accept/i }).click()
  await expect(to).toHaveURL(/\/dashboard/)
  await to.goto(ownership)
  await expect(to.getByRole('button', { name: 'Invite a new owner' })).toBeVisible()
  await from.goto(`${scenario.staff}/school/administration`)
  await expect(from.getByRole('button', { name: 'Edit preferences' })).toBeVisible()
  await from.getByTestId('user-menu').click()
  await expect(from.getByTestId('user-menu-support')).toBeVisible()
  await expect(from.getByTestId('user-menu-ownership')).toHaveCount(0)
  await from.goto(ownership)
  await expect(from.getByRole('button', { name: 'Invite a new owner' })).toHaveCount(0)
})
