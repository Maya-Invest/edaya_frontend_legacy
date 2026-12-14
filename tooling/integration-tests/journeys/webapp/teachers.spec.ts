import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'

import { assignTeacher } from '../../fixtures/teacher'

test.use({ seed: 'staff' })
test('W06 create a teacher, assign a homeroom and inspect the school year timetable', async ({ scenario }) => {
  const page = await owner(scenario)
  const tabs = await assignTeacher(page, `${scenario.staff}/school/teachers`)
  await tabs.getByRole('link', { name: 'Timetable', exact: true }).click()
  await expect(page.getByTestId('teacher-timetable-session')).toContainText('Class meeting')
  await page.reload()
  await expect(page.getByTestId('teacher-timetable-session')).toContainText('Class meeting')
  checkpoint('teacher-timetable')
})
