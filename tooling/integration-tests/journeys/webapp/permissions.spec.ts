import type { Scenario } from '../../fixtures/browser'
import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'
import { inviteColleague } from '../../fixtures/staff'

async function signIn(scenario: Scenario, email: string) {
  const page = await scenario.open()
  await page.goto(`${scenario.staff}/login`)
  await page.locator('[data-testid="auth-identifier"]:visible').fill(email)
  await page.locator('[data-testid="auth-submit"]:visible').click()
  await page.getByTestId('auth-test-reveal').click()
  await page.getByTestId('auth-test-entered').waitFor()
  await page.locator('[data-testid="auth-submit"]:visible').click()
  return page
}

test.use({ seed: 'staff' })
test('W07 staff registration, read-only profile and restricted school navigation', async ({ scenario }) => {
  const page = await owner(scenario)
  await scenario.failNext('GET /core/authorization/permission-catalog', 500)
  const email = await inviteColleague(page, scenario.staff, true)
  const colleague = await signIn(scenario, email)
  await expect(colleague).toHaveURL(/\/dashboard/)
  await colleague.goto(`${scenario.staff}/school/staff`)
  await expect(colleague.getByText('Awa Ba', { exact: true }).first()).toBeVisible()
  await expect(colleague.locator('a[href="/school/staff"]')).toBeVisible()
  await expect(colleague.locator('a[href="/school/students"]')).toHaveCount(0)
  checkpoint('restricted-navigation')
  const requests = (await scenario.inspect()).calls.filter(key => key.includes('/directory/students')).length
  await colleague.goto(`${scenario.staff}/school/students`)
  await expect(colleague.getByText('Nothing here yet', { exact: true })).toBeVisible()
  await expect(colleague).toHaveURL(/\/school\/students$/)
  expect((await scenario.inspect()).calls.filter(key => key.includes('/directory/students'))).toHaveLength(requests)
  checkpoint('restricted-directory')
  await colleague.getByRole('link', { name: 'Dashboard', exact: true }).click()
  await expect(colleague).toHaveURL(/\/dashboard/)
  const teacher = await signIn(scenario, 'teacher-portal@edaya.test')
  await expect(teacher).toHaveURL(url => url.pathname === '/login' && url.searchParams.get('portal') === 'teacher')
  await expect(teacher.getByTestId('teacher-portal-gate-banner')).toBeVisible()
  await expect(teacher.locator('aside#app-sidebar')).toHaveCount(0)
  checkpoint('teacher-portal')
  await teacher.goto(`${scenario.staff}/school/staff`)
  await expect(teacher).toHaveURL(url => url.pathname === '/login')
  await expect(teacher.locator('aside#app-sidebar')).toHaveCount(0)
  await expect(teacher.getByText('Awa Ba', { exact: true })).toHaveCount(0)
  checkpoint('teacher-direct-access')
  await expect(page).toHaveURL(/\/permissions/)
})
