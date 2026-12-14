import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport, testClock } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classGroupId, classroom, schoolId } from './classroom'

const contract = createContract()
const origin = 'http://127.0.0.1'
const academicYearId = '00000000-0000-4000-8000-000000000004'

test('the generated certificate workflow preserves the enrollment source, download grant and void reason', async () => {
  const clock = testClock()
  const handle = classroom()
  const requests: { path: string, method: string, body: object }[] = []
  function post(path: string, body: object) {
    const check = contract('POST', new URL(path, origin), body)
    const response = handle(path, body)
    expect(response.status).toBe(200)
    check(response.status, response.body)
    requests.push({ path, method: 'POST', body })
    return response.body
  }
  const studentId = clock.id()
  const sourceId = `enr-${studentId}`
  post('/core/commands/register-student', { id: studentId, requestId: studentId, schoolId, firstName: 'Noa', lastName: 'Diop' })
  post('/core/commands/enroll-student', { id: sourceId, studentId, classGroupId, createdAt: new Date(clock.now()).toISOString() })
  requests.length = 0
  const issue = { requestId: clock.id(), sourceId, studentId, templateKey: 'schooling-certificate.v1' as const, locale: 'fr' as const, academicYearId }
  const grant = { id: 'school-certificate' }
  const query = { academicYearId, studentId }
  const cancel = { requestId: clock.id(), issuanceId: grant.id, reason: 'Replacement requested' }
  const download = '/core/queries/grant-document-download'
  const list = '/core/queries/list-document-issuances'
  const transport = recordingTransport([
    post('/core/queries/list-document-templates', {}),
    post('/core/commands/request-document-issuance', issue),
    post(list, query),
    post(download, grant),
    post('/core/commands/void-document-issuance', cancel),
    post(list, query),
  ])
  const { commands, queries } = createSchoolClient(transport)
  expect(await queries.listDocumentTemplates({})).toMatchObject([{ templateKey: issue.templateKey }])
  expect(await commands.requestDocumentIssuance(issue)).toMatchObject({ id: grant.id, sourceId, status: 'ready' })
  expect(await queries.listDocumentIssuances(query)).toMatchObject([{ studentId, status: 'ready' }])
  expect(await queries.grantDocumentDownload(grant)).toMatchObject({ issuanceId: grant.id, fileName: 'SC-001.pdf' })
  expect(await commands.voidDocumentIssuance(cancel)).toMatchObject({ status: 'voided' })
  expect(await queries.listDocumentIssuances(query)).toMatchObject([{ status: 'voided', voidReason: cancel.reason }])
  expect(transport.requests.map(({ path, body, method }) => ({ path, body, method }))).toEqual(requests)
  expect(() => handle(download, grant)).toThrow('issued certificate')
  expect(classroom()(list, query).body).toEqual([])
})

test('a stamp requires matching uploaded bytes before the attachment can be linked to the school', async () => {
  const handle = classroom()
  const file = { purpose: 'school.stamp' as const, mimeType: 'image/png', sizeBytes: 3, fileName: 'stamp.png' }
  const create = '/core/commands/create-school-issuance-asset-upload'
  const finish = '/core/commands/complete-school-issuance-asset-upload'
  const intent = handle(create, file)
  contract('POST', new URL(create, origin), file)(intent.status, intent.body)
  const { attachmentId, storageKey, uploadUrl } = intent.body as { attachmentId: string, storageKey: string, uploadUrl: string }
  const completion = { ...file, id: attachmentId, storageKey, schoolId, ownerKind: 'school' as const, ownerId: schoolId, status: 'ready' as const }
  expect(() => handle(finish, completion)).toThrow('Unexpected stamp completion')
  expect(handle(new URL(uploadUrl).pathname, { bytes: Uint8Array.of(1, 2, 3).buffer }, 'PUT', file.mimeType).status).toBe(204)
  const linked = handle(finish, completion)
  contract('POST', new URL(finish, origin), completion)(linked.status, linked.body)
  const transport = recordingTransport([intent.body, linked.body])
  const { commands } = createSchoolClient(transport)
  expect(await commands.createSchoolIssuanceAssetUpload(file)).toMatchObject({ attachmentId })
  expect(await commands.completeSchoolIssuanceAssetUpload(completion)).toMatchObject({ id: attachmentId })
  expect(transport.requests.map(({ path, body }) => ({ path, body }))).toEqual([{ path: create, body: file }, { path: finish, body: completion }])
  expect(handle(`/core/entities/schools/${schoolId}`, {}).body).toMatchObject({ stampAttachmentId: attachmentId })
})
