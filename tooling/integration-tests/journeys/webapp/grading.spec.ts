import { checkpoint } from '../../coverage/checkpoint'
import { createQuiz } from '../../fixtures/academics'
import { expect, owner, test } from '../../fixtures/browser'
import { registerStudent } from '../../fixtures/student'

test.use({ seed: 'staff' })
test('W10 enter and submit a grade, review it and publish the student report', async ({ scenario }) => {
  const page = await owner(scenario)
  const { id: studentId, classId } = await registerStudent(page, `${scenario.staff}/school/students`)
  const workspace = `${scenario.staff}/classes/${classId}`
  const assessmentId = await createQuiz(page, workspace, classId)
  const gradebook = `${workspace}/evaluations/${assessmentId}/grading`
  const command = (name: string) => page.waitForResponse(res =>
    res.url().endsWith(`/commands/${name}`) && res.request().method() === 'POST', { timeout: 6500 })
  await page.goto(`${gradebook}?task=grade-entry&taskTarget=${assessmentId}&taskPanel=entry`)
  const score = page.locator('input[data-grade-input]')
  await expect(score).toHaveCount(1)
  await score.fill('16')
  const [recorded] = await Promise.all([
    command('record-assessment-result'),
    page.getByRole('button', { name: 'Save changed marks (1)' }).click(),
  ])
  expect(recorded.status()).toBe(200)
  expect(recorded.request().postDataJSON()).toMatchObject({ studentId, assessmentId, score: 16, designation: 'scored', expectedRevision: 0, expectedGradingRevision: 2 })
  const [submitted] = await Promise.all([
    command('submit-assessment-marks'),
    page.getByRole('button', { name: 'Submit marks', exact: true }).click(),
  ])
  expect(submitted.status()).toBe(200)
  expect(submitted.request().postDataJSON()).toMatchObject({ assessmentId, expectedRevision: 1, expectedGradingRevision: 2 })
  await expect(score).toHaveCount(0)
  await page.goto(gradebook)
  await expect(page.getByText('Marks: Submitted · Revision 2')).toBeVisible()
  const row = page.getByRole('row').filter({ hasText: 'Noa Diop' })
  await expect(row).toContainText('16')
  await expect(row).toContainText('Submitted')
  checkpoint('grade-submitted')

  await page.goto(`${workspace}/report-cards`)
  const actions = page.getByRole('button', { name: 'Row actions · Noa Diop' })
  await actions.click()
  const [generated] = await Promise.all([
    command('generate-report-card-result'),
    page.getByRole('menuitem', { name: 'Generate', exact: true }).click(),
  ])
  expect(generated.status()).toBe(200)
  const report = generated.request().postDataJSON()
  expect(report).toMatchObject({ studentId, periodId: '00000000-0000-4000-8000-000000000005' })
  await expect(row).toContainText('Generated')
  await actions.click()
  const [published] = await Promise.all([
    command('publish-report-card-result'),
    page.getByRole('menuitem', { name: 'Publish', exact: true }).click(),
  ])
  expect(published.status()).toBe(200)
  expect(published.request().postDataJSON()).toMatchObject({ studentId, id: report.id, periodId: report.periodId, reviewedGradingRevision: 2, reviewedDraftVersion: 1, reviewedReportConfigurationRevision: 3 })
  await expect(row).toContainText('Published')
  await page.reload()
  await expect(row).toContainText('Published')
  await expect(row).toContainText('16')
  checkpoint('report-published')
})
