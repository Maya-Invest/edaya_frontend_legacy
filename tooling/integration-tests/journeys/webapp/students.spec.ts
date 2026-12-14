import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'
import { registerStudent } from '../../fixtures/student'

test.use({ seed: 'staff' })
test('W04 register a student, inspect enrollment and confirm persisted class membership', async ({ scenario }) => {
  const page = await owner(scenario)
  const directory = `${scenario.staff}/school/students`
  const { id, classId } = await registerStudent(page, directory)
  await page.goto(`${directory}/${id}/profile`)
  await expect(page.getByTestId('student-profile')).toBeVisible()
  checkpoint('student-profile')
  await page.getByTestId('drawer-tab-bar').getByRole('link', { name: 'Enrollment', exact: true }).click()
  await expect(page.getByTestId('student-placement-date')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('student-placement-date')).toBeVisible()
  checkpoint('student-enrollment')
  const roster = `${scenario.staff}/classes/${classId}/students`
  await page.goto(roster)
  await page.reload()
  await expect(page.locator(`[data-entity-id="${id}"]`).first()).toContainText('Noa')
  checkpoint('student-roster')
  const second = await registerStudent(page, roster, 'Fatou')
  expect(second.classId).toBe(classId)
  await page.goto(directory)
  await expect(page.locator(`[data-entity-id="${second.id}"]`).first()).toContainText('Fatou')
  checkpoint('second-registration')
  await expect(page.locator(`[data-entity-id="${id}"]`).first()).toContainText('Noa')
  checkpoint('directory-list')
  await page.goto(`${directory}?q=Fatou&class=${classId}&status=active`)
  await expect(page.locator(`[data-entity-id="${second.id}"]`).first()).toContainText('Fatou')
  await expect(page.locator(`[data-entity-id="${id}"]`)).toHaveCount(0)
  await page.goBack()
  await expect(page.locator(`[data-entity-id="${id}"]`).first()).toContainText('Noa')
  checkpoint('student-reopened')
})
