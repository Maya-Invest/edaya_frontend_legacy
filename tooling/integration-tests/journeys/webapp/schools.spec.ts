import type { Page } from 'playwright/test'
import { chooseOption } from '../../../../apps/webapp/tests/integration/support/custom-select'
import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'
import { inviteColleague, signIn } from '../../fixtures/staff'

const other = '00000000-0000-4000-8000-000000000103'
const otherYear = '00000000-0000-4000-8000-000000000104'
async function change(page: Page, school: string, year: string) {
  const shell = page.getByTestId('app-shell')
  const previous = await shell.getAttribute('data-school-id')
  await page.getByTestId('academic-year-trigger').click()
  await chooseOption(page.getByTestId('workspace-school-choice'), school)
  await chooseOption(page.getByTestId('academic-year-choice'), year)
  expect(await shell.getAttribute('data-school-id')).toBe(previous)
  const request = page.waitForRequest(r => r.url().endsWith('/core/authorization/effective-grants') && r.method() !== 'OPTIONS')
  await page.getByTestId('academic-year-apply').click()
  expect((await request).headers()['x-school-id']).toBe(school)
  await expect(shell).toHaveAttribute('data-school-id', school)
  await expect(shell).toHaveAttribute('data-year-id', year)
}

test.use({ seed: 'schools' })
test('W03 preview school years, switch workspaces and restore the correct scoped selection', async ({ scenario }) => {
  const page = await owner(scenario)
  const shell = page.getByTestId('app-shell')
  const initial = await shell.getAttribute('data-school-id')
  const initialYear = await shell.getAttribute('data-year-id')
  expect(Boolean(initial && initialYear)).toBe(true)
  await change(page, other, otherYear)
  await expect(page.locator('#school-health-title')).toBeVisible()
  await page.reload()
  await expect(shell).toHaveAttribute('data-school-id', other)
  await expect(shell).toHaveAttribute('data-year-id', otherYear)
  await change(page, initial!, initialYear!)
  await expect(page.locator('#school-health-title')).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard/)
  checkpoint('school-restored')
})

test('W38 an invited colleague switches to a second staff profile and restores it on reload', async ({ scenario }) => {
  const page = await owner(scenario)
  const email = await inviteColleague(page, scenario.staff)
  await page.goto(`${scenario.staff}/dashboard`)
  await change(page, other, otherYear)
  await expect(page.locator('#school-health-title')).toBeVisible()
  expect(await inviteColleague(page, scenario.staff)).toBe(email)
  const colleague = await signIn(scenario, email)
  await expect(colleague).toHaveURL(/\/dashboard/)
  const shell = colleague.getByTestId('app-shell')
  await expect(shell).toBeVisible()
  await change(colleague, other, otherYear)
  await colleague.reload()
  await expect(shell).toHaveAttribute('data-school-id', other)
  await expect(shell).toHaveAttribute('data-year-id', otherYear)
  await colleague.goto(`${scenario.staff}/school/staff`)
  await expect(colleague.getByText('Awa Ba', { exact: true }).first()).toBeVisible()
  await expect(colleague.locator('a[href="/school/students"]')).toHaveCount(0)
  checkpoint('second-staff-profile')
})
