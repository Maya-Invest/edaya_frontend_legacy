import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport, testClock } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classroom, schoolId } from './classroom'

test('incident creation, student link, correction and resolution use the same recorded identifiers', async () => {
  const clock = testClock()
  const contract = createContract()
  const handle = classroom()
  const requests: { path: string, method: string, body: object }[] = []
  function post(command: string, body: object) {
    const path = `/core/commands/${command}`
    const validate = contract('POST', new URL(path, 'http://127.0.0.1'), body)
    const reply = handle(path, body)
    expect(reply.status).toBe(200)
    validate(reply.status, reply.body)
    requests.push({ method: 'POST', path, body })
    return reply.body
  }
  const studentId = clock.id()
  const incidentId = `inc-${studentId}-one`
  const createdAt = new Date(clock.now()).toISOString()
  const record = { id: incidentId, schoolId, title: 'Library book', description: 'Found', date: '2026-09-17', kind: 'minor_infraction' as const, classGroupId: null, lessonSessionId: null, createdAt }
  const participant = { id: `involv-${incidentId}-${studentId}`, studentId, role: 'subject' as const, notes: null, createdAt }
  const link = { ...participant, incidentId }
  const edit = { incidentId, title: 'Book returned' }
  const resolution = { incidentId, involvedStudents: [participant], resolutionNotes: 'Received' }
  post('register-student', { id: studentId, requestId: studentId, schoolId, firstName: 'Noa', lastName: 'Diop' })
  requests.length = 0
  const transport = recordingTransport([
    post('record-incident', record),
    post('add-student-involvement', link),
    post('update-incident', edit),
    post('resolve-incident-with-outcomes', resolution),
  ])
  const { commands } = createSchoolClient(transport)
  expect(await commands.recordIncident(record)).toMatchObject({ id: incidentId, status: 'open' })
  expect(await commands.addStudentInvolvement(link)).toEqual(link)
  expect(await commands.updateIncident(edit)).toMatchObject({ id: incidentId, title: edit.title, status: 'open' })
  expect(await commands.resolveIncidentWithOutcomes(resolution)).toMatchObject({
    incident: { id: incidentId, status: 'resolved', resolutionNotes: 'Received' },
    involvements: [link],
    sanctions: [],
  })
  expect(transport.requests.map(({ method, path, body }) => ({ method, path, body }))).toEqual(requests)
  expect(handle('/core/entities/incidents/list', { schoolId }).body).toMatchObject([{ id: incidentId, status: 'resolved' }])
  expect(classroom()('/core/entities/incidents/list', { schoolId }).body).toEqual([])
})
