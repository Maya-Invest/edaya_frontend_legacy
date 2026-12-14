import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport, testClock } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classGroupId, classroom, schoolId } from './classroom'

const contract = createContract()
const origin = 'http://127.0.0.1:9999'
const occurrence = { kind: 'daily' as const, date: '2026-12-13', classGroupId }
const sheetId = `daily:${classGroupId}:${occurrence.date}`
const submit = '/core/commands/submit-attendance'
const correct = '/core/commands/correct-attendance-mark'
const read = '/core/queries/get-attendance-call'

function rollCall() {
  const clock = testClock()
  const handle = classroom()
  const post = (path: string, input: object, status = 200) => {
    const check = contract('POST', new URL(path, origin), input)
    const response = handle(path, input)
    expect(response.status).toBe(status)
    check(status, response.body)
    return response.body
  }
  const studentId = clock.id()
  post('/core/commands/register-student', { id: studentId, requestId: studentId, schoolId, firstName: 'Noa', lastName: 'Diop' })
  post('/core/commands/enroll-student', { id: `enr-${studentId}`, studentId, classGroupId, createdAt: new Date(clock.now()).toISOString() })
  const entries = [{ studentId, status: 'absent' as const }]
  const command = { requestId: clock.id(), expectedVersion: 0, occurrence, entries }
  const correction = { requestId: clock.id(), recordId: 'mark-1', expectedVersion: 1, status: 'late' as const }
  return { command, correction, studentId, post, nextId: clock.id }
}

test('generated attendance requests keep daily keys, revisions and student marks through draft, submission and correction', async () => {
  const { command, correction, studentId, post, nextId } = rollCall()
  const draft = '/core/commands/save-attendance-draft'
  const finish = { ...command, expectedVersion: 1, requestId: nextId() }
  const paths = [read, draft, read, submit, read, correct, read]
  const inputs = [{ occurrence }, command, { occurrence }, finish, { occurrence }, correction, { occurrence }]
  const transport = recordingTransport(paths.map((path, i) => post(path, inputs[i]!)))
  const client = createSchoolClient(transport)
  const call = () => client.queries.getAttendanceCall({ occurrence })
  expect(await call()).toMatchObject({ key: sheetId, version: 0, students: [{ id: studentId }], submitted: false })
  expect(await client.commands.saveAttendanceDraft(command)).toMatchObject({ status: 'draft', version: 1 })
  expect(await call()).toMatchObject({ entries: command.entries, records: [], submitted: false })
  expect(await client.commands.submitAttendance(finish)).toMatchObject({ status: 'submitted', version: 2, id: sheetId })
  expect(await call()).toMatchObject({ submitted: true, records: [{ id: 'mark-1', studentId, status: 'absent', workflowVersion: 1 }] })
  expect(await client.commands.correctAttendanceMark(correction)).toMatchObject({ version: 2, record: { status: 'late' } })
  expect(await call()).toMatchObject({ records: [{ id: 'mark-1', studentId, status: 'late', workflowVersion: 2 }] })
  expect(transport.requests.map(({ path, method, body }) => ({ path, method, body }))).toEqual(
    paths.map((path, index) => ({ path, method: 'POST', body: inputs[index] })),
  )
})

test('an obsolete revision cannot overwrite attendance or leak into the same class in another scenario', () => {
  const { post, correction, command, studentId, nextId } = rollCall()
  const other = rollCall()
  post(submit, command)
  post(submit, { ...command, requestId: nextId() }, 409)
  post(correct, correction)
  post(correct, { ...correction, status: 'present', requestId: nextId() }, 409)
  const row = { studentId, status: 'late' }
  expect(post('/core/entities/attendance-records/list', { sheetId })).toMatchObject([row])
  expect(post('/core/queries/get-attendance-sheet-detail', { sheetId })).toMatchObject({ marks: [row] })
  expect(post('/core/queries/get-class-attendance-overview', { classGroupId })).toMatchObject({ studentCount: 1, days: [{ id: sheetId, recordedCount: 1 }] })
  expect(post('/core/queries/get-attendance-roster', { classGroupId })).toMatchObject({ students: [{ id: studentId }] })
  expect(other.post(read, { occurrence })).toMatchObject({ records: [], submitted: false, version: 0 })
})
