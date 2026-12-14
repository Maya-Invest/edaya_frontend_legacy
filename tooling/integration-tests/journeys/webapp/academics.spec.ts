import { checkpoint } from '../../coverage/checkpoint'
import { createQuiz } from '../../fixtures/academics'
import { expect, owner, test } from '../../fixtures/browser'

test.use({ seed: 'staff' })
test('W08 edit class capacity, offer a subject and create an assessment for that class', async ({ scenario }) => {
  const page = await owner(scenario)
  const groupId = '00000000-0000-4000-8000-000000000020'
  const group = `${scenario.staff}/configuration/structure/classes/${groupId}/profile`
  const workspace = `${scenario.staff}/classes/${groupId}`
  const form = page.getByTestId('form-modal')
  const submit = form.getByTestId('form-modal-submit')
  const command = (name: string) => page.waitForResponse(res =>
    res.url().endsWith(`/commands/${name}`) && res.request().method() === 'POST', { timeout: 6500 })

  await page.goto(`${group}?modal=edit`)
  const capacity = form.getByRole('spinbutton')
  await expect(capacity).toHaveValue('30')
  await page.waitForLoadState('networkidle')
  await capacity.fill('36')
  await expect(capacity).toHaveValue('36')
  const [updated] = await Promise.all([command('update-class-group-configuration'), submit.click()])
  expect(updated.status()).toBe(200)
  expect(updated.request().postDataJSON()).toMatchObject({ classGroupId: groupId, capacity: 36 })
  await expect(form).toBeHidden()
  await page.reload()
  await expect(page.getByText('36', { exact: true }).first()).toBeVisible()

  checkpoint('capacity-persisted')
  await createQuiz(page, workspace, groupId)
})
