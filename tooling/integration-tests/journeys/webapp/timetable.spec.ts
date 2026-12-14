import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'
import { planLesson, saveTeachingLog } from '../../fixtures/timetable'

test.use({ seed: 'staff' })
test('W11 plan a lesson, open the created session and record its teaching log', async ({ scenario }) => {
  const page = await owner(scenario)
  const lesson = await planLesson(page, scenario.staff)
  const note = await saveTeachingLog(page, lesson)
  await lesson.edit.first().click()
  await expect(lesson.form.locator('textarea').first()).toHaveValue(note)
  checkpoint('log-reopened')
})
