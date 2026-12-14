import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { entities } from './entities'

type Input = Record<string, unknown>
const timestamp = '2026-12-13T12:00:00.000Z'
const ok = (body: unknown): Reply => ({ status: 200, body: structuredClone(body) })

// A school-wide notice and a separate guardian thread with a question about that notice.
export function communicationHandlers(scope: typeof fixture) {
  const { id: recipientId, schoolId, subjectId } = scope.staff
  let notice: Input | undefined
  let target: Input | undefined
  let delivery: Input | undefined
  const id = 'conversation-exhibition'
  const question = 'Can families visit the exhibition?'
  const guardianId = 'guardian-diop'
  const guardianName = 'Mariam Diop'
  const conversation = {
    id,
    schoolId,
    guardianId,
    guardianName,
    destination: 'school',
    assignmentIds: [],
    subject: 'School exhibition',
    schoolName: scope.academic.school.name,
    status: 'awaiting_school',
    version: 1,
    lastSequence: 1,
    lastMessage: question,
    createdAt: timestamp,
    updatedAt: timestamp,
    awaitingSince: timestamp,
    unread: true,
    allowedActions: { reply: true, resolve: true, reason: null },
  }
  const messages = [{ id: 'message-1', conversationId: id, schoolId, sequence: 1, authorKind: 'guardian', authorId: guardianId, authorName: guardianName, authorSubjectId: 'guardian-subject', body: question, createdAt: timestamp }]
  let replyId: unknown
  return (path: string, input: Input): Reply | undefined => {
    if (delivery && path === `/core/entities/message-deliveries/${delivery.id}`)
      return ok(delivery)
    switch (path) {
      case '/core/entities/announcements/list': return ok(entities(notice ? [notice] : [], input))
      case '/core/entities/announcement-targets/list': return ok(entities(target ? [target] : [], input))
      case '/core/commands/create-announcement':
        if (notice || input.schoolId !== schoolId || input.createdBy !== recipientId)
          throw new Error('Unexpected notice or sender')
        notice = { ...input, status: 'draft' }
        return ok(notice)
      case '/core/commands/add-target':
        if (!notice || notice.id !== input.announcementId || notice.status !== 'draft' || input.targetKind !== 'school' || target)
          throw new Error('Expected a single school-wide target for a draft notice')
        target = { ...input }
        return ok(target)
      case '/core/commands/publish-announcement':
        if (!target || !notice || notice.id !== input.announcementId || notice.status !== 'draft')
          throw new Error('Expected a draft notice with a selected audience')
        Object.assign(notice, { status: 'published', publishedAt: timestamp })
        delivery = {
          id: 'delivery-exhibition',
          schoolId,
          announcementId: notice.id,
          subjectId,
          recipientId,
          recipientKind: 'staff',
          status: 'sent',
          title: notice.title,
          body: notice.content,
          createdAt: timestamp,
          sentAt: timestamp,
          updatedAt: timestamp,
        }
        return ok(notice)
      case '/core/entities/message-deliveries/list':
      case '/core/entities/message-deliveries/count': {
        const rows = entities(delivery ? [delivery] : [], input)
        return ok(path.endsWith('/count') ? { count: rows.length } : rows)
      }
      case '/core/commands/mark-delivery-read':
        if (!delivery || input.deliveryId !== delivery.id)
          throw new Error('Unknown notification')
        Object.assign(delivery, { status: 'read', readAt: timestamp })
        return ok(delivery)
      case '/core/queries/list-conversations': {
        const offset = Number(input.offset)
        const limit = Number(input.limit)
        const visible = notice?.status === 'published' && (!input.destination || input.destination === 'school')
          && (!input.status || input.status === conversation.status)
          && (!input.search || conversation.subject.toLowerCase().includes(String(input.search).toLowerCase()))
        return ok({ offset, limit, total: visible ? 1 : 0, items: visible && !offset ? [conversation] : [], unreadCount: visible && conversation.unread ? 1 : 0 })
      }
      case '/core/queries/get-conversation':
        if (notice?.status === 'published' && input.conversationId === id)
          return ok({ conversation, messages, hasMore: false })
        break
      case '/core/commands/mark-conversation-read':
        if (notice?.status !== 'published' || input.conversationId !== id || input.throughSequence !== conversation.lastSequence)
          throw new Error('Expected receipt for the displayed message')
        conversation.unread = false
        return ok(input)
      case '/core/commands/reply-conversation':
        if (notice?.status !== 'published' || input.conversationId !== id || typeof input.body !== 'string' || !input.requestId)
          throw new Error('Unexpected conversation reply')
        if (replyId === input.requestId && input.body === conversation.lastMessage)
          return ok(conversation)
        if (input.expectedVersion !== conversation.version)
          return { status: 409, body: { code: 'CONVERSATION_CHANGED', message: 'Conversation changed' } }
        replyId = input.requestId
        conversation.version++
        conversation.lastSequence++
        conversation.lastMessage = input.body
        conversation.status = 'awaiting_guardian'
        messages.push({ id: `message-${conversation.lastSequence}`, conversationId: id, schoolId, sequence: conversation.lastSequence, authorKind: 'staff', authorId: recipientId, authorSubjectId: subjectId, authorName: 'Owner Account', body: input.body, createdAt: timestamp })
        return ok(conversation)
    }
  }
}
