import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport, testClock } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classroom, schoolId } from './classroom'

const validate = createContract()
const origin = 'http://127.0.0.1'
const period = '00000000-0000-4000-8000-000000000005'

test('calendar edits retain date representation and publication, and grade scales preserve request IDs and revisions', async () => {
  const handle = classroom()
  const clock = testClock()
  const requests: { method: string, path: string, body: object | undefined }[] = []
  const replies: unknown[] = []
  function record(path: string, body?: object) {
    const method = body ? 'POST' : 'GET'
    const check = validate(method, new URL(path, origin), body)
    const reply = handle(path, body ?? {}, method)
    expect(reply.status).toBe(200)
    check(reply.status, reply.body)
    replies.push(reply.body)
    requests.push({ method, path, body })
    return reply.body
  }
  const read = `/core/entities/academic-periods/${period}`
  const original = record(read) as object
  const edit = { ...original, name: 'Autumn term' }
  record('/core/entities/academic-periods/save', edit)
  record(read)
  const id = clock.id()
  const metadata = { name: 'Language assessment', minScore: 0, maxScore: 20, decimalPlaces: 2, roundingMode: 'nearest' as const }
  const create = { id, requestId: clock.id(), action: 'metadata' as const, expectedRevision: 0, metadata }
  const update = { ...create, requestId: clock.id(), expectedRevision: 1, metadata: { ...metadata, name: 'Language proficiency' } }
  const remove = { id, requestId: clock.id(), action: 'delete' as const, expectedRevision: 2 }
  const command = '/core/commands/configure-grade-scale'
  record(command, create)
  record(command, update)
  expect(handle(command, { ...update, requestId: clock.id() }).status).toBe(409)
  record('/core/entities/grade-scales/list', { schoolId })
  record(command, remove)
  const transport = recordingTransport(replies)
  const { commands, entities } = createSchoolClient(transport)
  const saved = await entities.academicPeriods.get(period)
  if (!saved || typeof saved !== 'object')
    throw new Error('Expected the stored academic period')
  expect(saved).toMatchObject({ id: period, isPublished: true })
  expect(await entities.academicPeriods.save({ ...saved, name: edit.name })).toEqual(edit)
  expect(await entities.academicPeriods.get(period)).toEqual(edit)
  expect(await commands.configureGradeScale(create)).toMatchObject({ id, revision: 1 })
  expect(await commands.configureGradeScale(update)).toMatchObject({ id, revision: 2 })
  expect(await entities.gradeScales.list({ schoolId })).toMatchObject([{ id, name: update.metadata.name }])
  expect(await commands.configureGradeScale(remove)).toMatchObject({ id })
  expect(transport.requests.map(({ method, path, body }) => ({ method, path, body }))).toEqual(requests)
  expect(handle('/core/entities/grade-scales/list', { schoolId }).body).toEqual([])
  expect(classroom()(read, {}, 'GET').body).toEqual(original)
})
