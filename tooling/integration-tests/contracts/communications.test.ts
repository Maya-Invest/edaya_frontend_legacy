import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classroom, schoolId } from './classroom'

const contract = createContract()
const origin = 'http://127.0.0.1:9999'
const createdBy = '00000000-0000-4000-8000-000000000006'
const createdAt = '2026-12-13T12:00:00.000Z'
const announcementId = 'ann-school'
const conversationId = 'conversation-exhibition'
const deliveryId = 'delivery-exhibition'
const notice = { id: announcementId, schoolId, createdBy, createdAt, title: 'School exhibition', content: 'Visit us on Thursday.', priority: 'normal' as const }
const target = { id: 'tgt-school', announcementId, targetKind: 'school' as const, createdAt }
const query = { order: 'latest' as const, limit: 25, offset: 0 }
const detail = { conversationId, limit: 50 }
const receipt = { conversationId, throughSequence: 1 }
const reply = { conversationId, expectedVersion: 1, requestId: '00000000-0000-4000-8000-000000000071', body: 'Thursday morning.' }

function school() {
  const handle = classroom()
  const requests: { path: string, method: string, body: object }[] = []
  function post(path: string, input: object, status = 200) {
    const validate = contract('POST', new URL(path, origin), input)
    const response = handle(path, input)
    expect(response.status).toBe(status)
    validate(status, response.body)
    requests.push({ path, method: 'POST', body: input })
    return response.body
  }
  const publication = [
    post('/core/commands/create-announcement', notice),
    post('/core/commands/add-target', target),
    post('/core/commands/publish-announcement', { announcementId }),
  ]
  return { publication, post, requests }
}

test('announcements, guardian replies and receipts retain generated request bodies and response types', async () => {
  const { publication, post, requests } = school()
  const transport = recordingTransport([
    ...publication,
    post('/core/queries/list-conversations', query),
    post('/core/queries/get-conversation', detail),
    post('/core/commands/mark-conversation-read', receipt),
    post('/core/commands/reply-conversation', reply),
    post('/core/commands/mark-delivery-read', { deliveryId }),
  ])
  const { commands, queries } = createSchoolClient(transport)
  expect(await commands.createAnnouncement(notice)).toMatchObject({ id: announcementId, status: 'draft' })
  expect(await commands.addTarget(target)).toMatchObject({ targetKind: 'school' })
  expect(await commands.publishAnnouncement({ announcementId })).toMatchObject({ status: 'published' })
  expect(await queries.listConversations(query)).toMatchObject({ total: 1, unreadCount: 1 })
  expect(await queries.getConversation(detail)).toMatchObject({ conversation: { id: conversationId, version: 1 } })
  expect(await commands.markConversationRead(receipt)).toMatchObject(receipt)
  expect(await commands.replyConversation(reply)).toMatchObject({ id: conversationId, version: 2 })
  expect(await commands.markDeliveryRead({ deliveryId })).toMatchObject({ announcementId, status: 'read' })
  expect(transport.requests.map(({ path, method, body }) => ({ path, method, body }))).toEqual(requests)
})

test('a retried reply is recorded once, a stale reply conflicts and another school scenario remains untouched', () => {
  const { post } = school()
  const other = school()
  const path = '/core/commands/reply-conversation'
  expect(post(path, reply)).toEqual(post(path, reply))
  expect(post(path, { ...reply, requestId: '00000000-0000-4000-8000-000000000072' }, 409)).toMatchObject({ code: 'CONVERSATION_CHANGED' })
  expect(post('/core/queries/get-conversation', detail)).toMatchObject({ conversation: { version: 2, lastSequence: 2 } })
  expect(other.post('/core/queries/get-conversation', detail)).toMatchObject({ conversation: { version: 1, lastSequence: 1 } })
})
