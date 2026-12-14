import { checkpoint } from '../../coverage/checkpoint'
import { openDailyRollCall } from '../../fixtures/attendance'
import { expect, owner, test } from '../../fixtures/browser'
import { registerStudent } from '../../fixtures/student'

test.use({ seed: 'staff' })
test('W09 submit daily attendance, correct the saved absence and reload the day', async ({ scenario }) => {
  const page = await owner(scenario)
  const { id, classId } = await registerStudent(page, `${scenario.staff}/school/students`)
  await openDailyRollCall(page, scenario.staff, classId, id)
  const submit = page.getByTestId('form-modal-submit')
  const command = (name: string) => page.waitForResponse(res =>
    res.url().endsWith(`/commands/${name}`) && res.request().method() === 'POST', { timeout: 6500 })
  const [created] = await Promise.all([command('submit-attendance'), submit.click()])
  expect(created.status()).toBe(200)
  const initial = created.request().postDataJSON()
  expect(initial).toMatchObject({
    requestId: expect.any(String),
    expectedVersion: 0,
    occurrence: { kind: 'daily', classGroupId: classId, date: '2026-12-13' },
    entries: [{ studentId: id, status: 'absent' }],
  })
  await expect(page).toHaveURL(url => decodeURIComponent(url.pathname).endsWith(`/attendance/daily:${classId}:2026-12-13`))
  const row = page.getByRole('listitem').filter({ hasText: 'Noa Diop' })
  await expect(row).toContainText('Absent')
  await page.waitForLoadState('networkidle')
  await page.reload()
  await expect(row).toContainText('Absent')
  checkpoint('absence-recorded')
  await row.getByRole('button', { name: 'Edit' }).click()
  await page.getByTestId('attendance-status-select').click()
  await page.getByTestId('attendance-status-late').click()
  await scenario.failNext('POST /core/commands/correct-attendance-mark', 409)
  const [rejected] = await Promise.all([command('correct-attendance-mark'), submit.click()])
  expect(rejected.status()).toBe(409)
  await expect(submit).toBeEnabled()
  await expect(page.getByTestId('attendance-status-select')).toContainText('Late')
  const [corrected] = await Promise.all([command('correct-attendance-mark'), submit.click()])
  expect(corrected.status()).toBe(200)
  const change = corrected.request().postDataJSON()
  expect(change).toMatchObject({ recordId: 'mark-1', status: 'late', expectedVersion: 1, requestId: expect.any(String) })
  expect(change.requestId).not.toBe(initial.requestId)
  await expect(submit).toBeHidden()
  await expect(row).toContainText('Late')
  await page.reload()
  await expect(row).toContainText('Late')
  await expect(row).not.toContainText('Absent')
  const { calls } = await scenario.inspect()
  expect(calls.filter(call => call === 'POST /core/commands/submit-attendance')).toHaveLength(1)
  expect(calls.filter(call => call === 'POST /core/commands/correct-attendance-mark')).toHaveLength(2)
  checkpoint('absence-corrected')
})
