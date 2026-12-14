import { checkpoint } from '../../coverage/checkpoint'
import { expect, provision, test } from '../../fixtures/browser'

test.use({ seed: 'invited' })
test('W02 configure and provision the school, then reopen the dashboard', async ({ scenario }) => {
  const page = await provision(scenario, true)
  await expect(page.locator('#school-health-title')).toBeVisible()
  await page.reload()
  await expect(page.locator('#school-health-title')).toBeVisible()
  expect((await scenario.inspect()).calls.filter(path => path.endsWith('/onboarding/provision'))).toHaveLength(1)
  checkpoint('provision-once')
})
