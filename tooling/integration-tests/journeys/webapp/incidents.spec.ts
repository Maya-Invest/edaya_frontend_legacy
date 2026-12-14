import { owner, test } from '../../fixtures/browser'
import { inspectIncident, reportIncident, resolveIncident } from '../../fixtures/incidents'

test.use({ seed: 'staff' })
test('W19 record a school incident, link a student, edit, resolve and check the student record', async ({ scenario }) => {
  const page = await owner(scenario)
  const { detail, studentId } = await reportIncident(page, scenario.staff)
  await resolveIncident(page, detail)
  await inspectIncident(page, scenario.staff, studentId)
})
