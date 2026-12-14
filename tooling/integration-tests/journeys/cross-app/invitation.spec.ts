import { checkpoint } from '../../coverage/checkpoint'
import { expect, invite, operator, provision, test } from '../../fixtures/browser'

test('X01 invitation → owner account → provision → dashboard → admin directory', async ({ scenario }) => {
  const admin = await operator(scenario)
  await expect(admin.getByText('Invited browser school')).toHaveCount(0)
  await invite(admin)
  await provision(scenario)
  await admin.reload()
  await expect(admin.getByText('Invited browser school', { exact: true }).first()).toBeVisible()
  expect((await scenario.inspect()).calls.filter(call => call === 'POST /core/onboarding/provision')).toHaveLength(1)
  checkpoint('admin-provision-confirmed')
})
