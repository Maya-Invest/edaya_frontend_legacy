import type { Page } from 'playwright/test'
import { chooseOption } from '../../../../apps/webapp/tests/integration/support/custom-select'
import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'
import { inviteColleague, openStaffTab, seededRoster, signIn } from '../../fixtures/staff'

const other = { school: '00000000-0000-4000-8000-000000000103', year: '00000000-0000-4000-8000-000000000104' }

async function currentWorkspace(page: Page) {
  const shell = page.getByTestId('app-shell')
  await expect(shell).toHaveAttribute('data-school-id', /.+/)
  await expect(shell).toHaveAttribute('data-year-id', /.+/)
  const school = await shell.getAttribute('data-school-id')
  const year = await shell.getAttribute('data-year-id')
  if (!school || !year)
    throw new Error('Expected an active school and academic year')
  return { school, year }
}

async function change(page: Page, { school, year }: typeof other) {
  const shell = page.getByTestId('app-shell')
  const previous = await shell.getAttribute('data-school-id')
  expect(previous).not.toBe(school)
  await page.getByTestId('academic-year-trigger').click()
  await chooseOption(page.getByTestId('workspace-school-choice'), school)
  await chooseOption(page.getByTestId('academic-year-choice'), year)
  expect(await shell.getAttribute('data-school-id')).toBe(previous)
  const [grants] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/core/authorization/effective-grants')
      && response.request().headers()['x-school-id'] === school),
    page.getByTestId('academic-year-apply').click(),
  ])
  expect(grants.ok()).toBe(true)
  await expect(shell).toHaveAttribute('data-school-id', school)
  await expect(shell).toHaveAttribute('data-year-id', year)
}

test.use({ seed: 'schools' })
test('W03 preview school years, switch workspaces and restore the correct scoped selection', async ({ scenario }) => {
  const page = await owner(scenario)
  const shell = page.getByTestId('app-shell')
  const initial = await currentWorkspace(page)
  await change(page, other)
  await expect(page.locator('#school-health-title')).toBeVisible()
  await page.reload()
  await expect(shell).toHaveAttribute('data-school-id', other.school)
  await expect(shell).toHaveAttribute('data-year-id', other.year)
  await change(page, initial)
  await expect(page.locator('#school-health-title')).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard/)
  // No tab-local selection and several memberships. Never use the link to guess a school.
  const calls = (await scenario.inspect()).calls.length
  const tab = await openStaffTab(page, `${scenario.staff}${seededRoster}`)
  await expect(tab.locator('#school-health-title')).toBeVisible()
  await expect(tab).toHaveURL(/\/dashboard$/)
  expect((await scenario.inspect()).calls.slice(calls)).not.toContain('GET /core/directory/students')
  await tab.close()
  checkpoint('school-restored')
})

test('W38 an invited colleague switches to a second staff profile and restores it on reload', async ({ scenario }) => {
  const page = await owner(scenario)
  const first = await currentWorkspace(page)
  const email = await inviteColleague(page, scenario.staff)
  await page.goto(`${scenario.staff}/dashboard`)
  await change(page, other)
  await expect(page.locator('#school-health-title')).toBeVisible()
  expect(await inviteColleague(page, scenario.staff)).toBe(email)
  const colleague = await signIn(scenario, email)
  await expect(colleague).toHaveURL(/\/dashboard/)
  const shell = colleague.getByTestId('app-shell')
  // The two staff actor IDs are generated independently, so either membership can sort first.
  const initial = await currentWorkspace(colleague)
  expect([first, other]).toContainEqual(initial)
  const target = initial.school === other.school ? first : other
  await change(colleague, target)
  await colleague.reload()
  await expect(shell).toHaveAttribute('data-school-id', target.school)
  await expect(shell).toHaveAttribute('data-year-id', target.year)
  await change(colleague, initial)
  await colleague.goto(`${scenario.staff}/school/staff`)
  await expect(colleague.getByText('Awa Ba', { exact: true }).first()).toBeVisible()
  await expect(colleague.locator('a[href="/school/students"]')).toHaveCount(0)
  checkpoint('second-staff-profile')
})
