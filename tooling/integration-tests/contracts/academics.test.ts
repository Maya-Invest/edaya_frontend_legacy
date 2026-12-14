import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classGroupId, classroom } from './classroom'

const contract = createContract()
const origin = 'http://127.0.0.1:9999'
const periodId = '00000000-0000-4000-8000-000000000005'
const classSubjectId = 'geometry-6'
const offering = { classSubjectId, expectedParticipationRevision: 1, isOffered: true }

test('generated class, subject and assessment commands preserve scope, revisions and editor responses', async () => {
  const handle = classroom()
  const configuration = { classGroupId, capacity: 36 }
  const assessment = {
    id: 'asm-quiz',
    classSubjectId,
    classGroupId,
    periodId,
    title: 'Angles and polygons',
    kind: 'quiz' as const,
    maxScore: 20,
    startsAt: '2026-12-14T09:00:00Z',
    endsAt: '2026-12-14T10:00:00Z',
    dueAt: null,
    lessonSessionId: null,
    attachments: [],
  }
  const inputs = [configuration, offering, assessment, { classGroupId, periodId }]
  const paths = ['/commands/update-class-group-configuration', '/commands/set-class-subject-offered', '/commands/create-assessment', '/queries/get-assessment-editor-context'].map(suffix => `/core${suffix}`)
  const responses = paths.map((path, i) => {
    const result = handle(path, inputs[i]!)
    expect(result.status).toBe(200)
    return structuredClone(result.body)
  })
  const transport = recordingTransport(responses)
  const client = createSchoolClient(transport)
  expect(await client.commands.updateClassGroupConfiguration(configuration)).toMatchObject({ id: classGroupId, capacity: 36 })
  expect(await client.commands.setClassSubjectOffered(offering)).toMatchObject({ id: classSubjectId, participationRevision: 2, isOffered: true })
  const saved = await client.commands.createAssessment(assessment)
  const editor = await client.queries.getAssessmentEditorContext({ classGroupId, periodId })
  expect(editor).toMatchObject({ assessmentsRaw: [saved] })
  expect(transport.requests.map(row => row.body)).toEqual(inputs)
  for (const [index, { method, path, body }] of transport.requests.entries()) {
    expect(method).toBe('POST')
    expect(path).toBe(paths[index]!)
    contract(method, new URL(path, origin), body)(200, responses[index])
  }
})

test('conflicting participation revisions cannot overwrite the accepted offering or another scenario', () => {
  const first = classroom()
  const second = classroom()
  const path = '/core/commands/set-class-subject-offered'
  expect(first(path, offering).status).toBe(200)
  expect(first(path, { ...offering, isOffered: false }).status).toBe(409)
  const query = '/core/queries/get-class-teaching-workspace'
  const workspace = first(query, { classGroupId }).body
  contract('POST', new URL(query, origin), { classGroupId })(200, workspace)
  expect(workspace).toMatchObject({ classSubjectsRaw: [{ isOffered: true, participationRevision: 2 }] })
  expect(second(query, { classGroupId }).body).toMatchObject({ classSubjectsRaw: [{ isOffered: false, participationRevision: 1 }] })
})
