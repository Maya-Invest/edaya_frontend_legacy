import { chooseOption } from '../../../../apps/webapp/tests/integration/support/custom-select'
import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'

test.use({ seed: 'schools' })
test('W03 preview school years, switch workspaces and restore the correct scoped selection', async ({ scenario }) => {
  const page = await owner(scenario)
  const shell = page.getByTestId('app-shell')
  const initial = await shell.getAttribute('data-school-id')
  const initialYear = await shell.getAttribute('data-year-id')
  expect(Boolean(initial && initialYear)).toBe(true)
  const other = '00000000-0000-4000-8000-000000000103'
  const otherYear = '00000000-0000-4000-8000-000000000104'
  async function change(school: string, year: string) {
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
    await expect(page.locator('#school-health-title')).toBeVisible()
  }
  await change(other, otherYear)
  await page.reload()
  await expect(shell).toHaveAttribute('data-school-id', other)
  await expect(shell).toHaveAttribute('data-year-id', otherYear)
  await change(initial!, initialYear!)
  await expect(page).toHaveURL(/\/dashboard/)
  checkpoint('school-restored')
})
