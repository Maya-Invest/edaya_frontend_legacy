import { owner, test } from '../../fixtures/browser'
import { publish, readNotice, respond } from '../../fixtures/communications'

test.use({ seed: 'staff' })
test('W13 publish a school announcement, answer a guardian and persist notification read state', async ({ scenario }) => {
  const page = await owner(scenario)
  const announcementId = await publish(page, scenario.staff)
  await respond(page, scenario.staff)
  await readNotice(page, scenario.staff, announcementId)
})
