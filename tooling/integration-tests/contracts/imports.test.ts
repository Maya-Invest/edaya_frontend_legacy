import { Buffer } from 'node:buffer'
import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classroom } from './classroom'

const contract = createContract()
const origin = 'http://127.0.0.1'
const academicYearId = '00000000-0000-4000-8000-000000000004'
const create = { academicYearId, defaultOnExisting: 'M' as const, enrollmentEffectiveDate: null }
const file = { type: 'students' as const, format: 'csv' as const }
const content = 'first_name,last_name,identifier,class_name,enrollment_effective_date\nAya,Touré,IMP-001,6ème 1,2026-09-01\n'

test('the generated client submits the exact CSV and approves only the reviewed revision and digest', async () => {
  const handle = classroom()
  const requests: { path: string, method: string, body: object }[] = []
  const replies: unknown[] = []
  function post(action: string, body: object) {
    const path = `/core/imports/${action}`
    const validate = contract('POST', new URL(path, origin), body)
    const result = handle(path, body)
    expect(result.status).toBe(200)
    validate(result.status, result.body)
    requests.push({ path, method: 'POST', body })
    replies.push(result.body)
    return result.body
  }
  const { id: batchId } = post('create', create) as { id: string }
  const batch = { batchId }
  const upload = { ...batch, type: file.type, fileName: 'students.csv', base64: Buffer.from(content).toString('base64') }
  post('template', file)
  expect(() => handle('/core/imports/submit', { ...upload, base64: 'AA==' })).toThrow('upload')
  const { fileId } = post('submit', upload) as { fileId: string }
  const { batch: preview } = post('validate', batch) as { batch: { revision: number, previewDigest: string } }
  const approval = { ...batch, revision: preview.revision, previewDigest: preview.previewDigest }
  const report = { ...batch, fileId, format: file.format }
  expect(() => handle('/core/imports/confirm', { ...approval, revision: 1 })).toThrow('revision')
  expect(() => handle('/core/imports/confirm', { ...approval, previewDigest: 'obsolete' })).toThrow('digest')
  post('confirm', approval)
  post('status', batch)
  post('detail', batch)
  post('history', { limit: 100 })
  post('report', report)
  const transport = recordingTransport(replies)
  const { imports } = createSchoolClient(transport)
  expect(await imports.create(create)).toMatchObject({ id: batchId, state: 'draft' })
  expect(await imports.template(file)).toMatchObject({ fileName: 'students-v2.csv' })
  expect(await imports.submit(upload)).toMatchObject({ fileId })
  expect(await imports.validate(batch)).toMatchObject({ batch: preview, counts: { pending: 1 } })
  expect(await imports.confirm(approval)).toMatchObject({ state: 'running' })
  expect(await imports.status(batch)).toMatchObject({ counts: { created: 1 } })
  expect(await imports.detail(batch)).toMatchObject({ rows: [{ outcome: 'created' }] })
  expect(await imports.history({ limit: 100 })).toMatchObject({ batches: [{ state: 'completed' }] })
  expect(await imports.report(report)).toMatchObject({ fileName: 'corrections-students.csv' })
  expect(transport.requests.map(({ path, method, body }) => ({ path, method, body }))).toEqual(requests)
  expect(handle('/core/imports/status', batch).body).toMatchObject({ counts: { created: 1 } })
  expect(handle('/core/directory/students', { q: 'IMP-001' }).body).toMatchObject({ total: 1 })
  expect(classroom()('/core/imports/history', { limit: 100 }).body).toEqual({ batches: [] })
})
