import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport, testClock } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classGroupId, classroom, schoolId } from './classroom'

const contract = createContract()
const origin = 'http://127.0.0.1:9999'
const create = '/core/commands/create-schedule'
const materialize = '/core/commands/materialize-schedule'
const read = '/core/queries/get-teacher-workflow-state'
const save = '/core/commands/save-teacher-logbook'

function plannedClass() {
  const handle = classroom()
  function post(path: string, input: object, status = 200) {
    const check = contract('POST', new URL(path, origin), input)
    const response = handle(path, input)
    expect(response.status).toBe(status)
    check(status, response.body)
    return response.body
  }
  const classSubjectId = 'geometry-6'
  post('/core/commands/set-class-subject-offered', { classSubjectId, expectedParticipationRevision: 1, isOffered: true })
  const clock = testClock()
  const schedule = {
    id: 'sched-one',
    schoolId,
    classGroupId,
    classSubjectId,
    scheduleKind: 'lesson' as const,
    title: 'Compass',
    isRecurring: false,
    dayOfWeek: null,
    specificDate: '2026-12-07',
    startTime: '08:00',
    endTime: '09:00',
    createdAt: new Date(clock.now()).toISOString(),
  }
  const batch = { scheduleId: schedule.id }
  const request = { proposal: { workflow: 'logbook' as const, formatVersion: 2 as const, targetId: 'sched-one:2026-12-07', sessionNote: null, progress: [] } }
  const command = { requestId: clock.id(), expectedVersion: 0, proposal: { ...request.proposal, sessionNote: 'Using a compass' } }
  return { schedule, batch, request, command, post }
}

test('timetable requests preserve one-off dates and the generated occurrence id through workflow state and logbook saves', async () => {
  const { schedule, batch, request, command, post } = plannedClass()
  const paths = [create, materialize, read, save, read]
  const inputs = [schedule, batch, request, command, request]
  const transport = recordingTransport(paths.map((path, i) => post(path, inputs[i]!)))
  const client = createSchoolClient(transport)
  expect(await client.commands.createSchedule(schedule)).toEqual(schedule)
  expect(await client.commands.materializeSchedule(batch)).toMatchObject([{ id: request.proposal.targetId, startsAt: '2026-12-07T08:00:00.000Z' }])
  expect(await client.queries.getTeacherWorkflowState(request)).toMatchObject({ version: 0, official: request.proposal })
  expect(await client.commands.saveTeacherLogbook(command)).toMatchObject({ version: 1, payload: command.proposal })
  expect(await client.queries.getTeacherWorkflowState(request)).toMatchObject({ version: 1, official: command.proposal })
  expect(transport.requests.map(({ method, path, body }) => ({ method, path, body }))).toEqual(
    paths.map((path, i) => ({ method: 'POST', path, body: inputs[i] })),
  )
})

test('materialization retries preserve a saved log and stale edits cannot overwrite it or another scenario', () => {
  const first = plannedClass()
  const other = plannedClass()
  for (const { schedule, batch, post } of [first, other]) {
    post(create, schedule)
    post(materialize, batch)
  }
  first.post(save, first.command)
  first.post(save, { ...first.command, proposal: { ...first.request.proposal, sessionNote: 'Stale' } }, 409)
  expect(first.post(materialize, first.batch)).toMatchObject([{ sessionNote: first.command.proposal.sessionNote }])
  expect(other.post(read, other.request)).toMatchObject({ version: 0, official: other.request.proposal })
})
