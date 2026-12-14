import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'

test.use({ seed: 'staff' })
test('W20 correction deep link, related pending record, Back and Close preserve the queue filter', async ({ scenario }) => {
  const page = await owner(scenario)
  const queue = `${scenario.staff}/school/corrections?workflow=attendance`
  const deepLink = `${queue}&correction=first`
  await page.goto(deepLink)
  const drawer = page.getByTestId('correction-drawer')
  const morning = drawer.getByText('Review morning roll call', { exact: true })
  await expect(morning).toBeVisible()
  await page.reload()
  await expect(morning).toBeVisible()
  await drawer.getByRole('button', { name: 'Open next pending request', exact: true }).click()
  await expect(page).toHaveURL(/correction=second/)
  await expect(drawer.getByText('Review afternoon roll call', { exact: true })).toBeVisible()
  await drawer.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL(deepLink)
  await expect(morning).toBeVisible()
  await drawer.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(drawer).toBeHidden()
  await expect(page).toHaveURL(queue)
  await expect(page.locator('[data-entity-id=first]').first()).toBeVisible()
  checkpoint('drawer-history')
})
