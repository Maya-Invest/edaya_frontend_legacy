import { owner, test } from '../../fixtures/browser'
import { configureScale, deleteScale, reviewPeriod, savePeriod } from '../../fixtures/calendar'

test.use({ seed: 'staff' })
test('W17 reject overlapping dates, rename the academic period and manage a grading scale', async ({ scenario }) => {
  const page = await owner(scenario)
  await reviewPeriod(page, scenario.staff)
  await savePeriod(page)
  const id = await configureScale(page, scenario.staff)
  await deleteScale(page, scenario.staff, id)
})
