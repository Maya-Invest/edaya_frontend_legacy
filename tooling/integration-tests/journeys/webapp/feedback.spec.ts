import { owner, test } from '../../fixtures/browser'
import { archiveReview, moderate, publishReview } from '../../fixtures/feedback'

test.use({ seed: 'staff' })
test('W14 close a family campaign, moderate feedback, publish results and archive', async ({ scenario }) => {
  const page = await owner(scenario)
  await moderate(page, scenario.staff)
  await publishReview(page)
  await archiveReview(page)
})
