import type fixture from './fixtures/school.json'

type Input = Record<string, unknown>
const createdAt = '2026-12-13T12:00:00.000Z'
const expiresAt = '2026-12-13T13:00:00.000Z'
const conflict = { status: 409, body: { code: 'ADMIN_REVISION_CONFLICT', message: 'Conflict' } }
const success = (body: unknown) => ({ status: 200, body })

export function operations(data: typeof fixture, list: (items: unknown[], input: Input) => unknown) {
  const { actorId, subjectId, email, permissions } = data.operator
  const delivery = { id: 'delivery', schoolId: 'browser-school', title: 'Browser notification', status: 'sent', createdAt, updatedAt: createdAt }
  const audit: Input[] = []
  const grants: Input[] = []
  const replies: Input[] = []
  const cases: Input[] = []
  const users = [{ id: actorId, subjectId, email, permissions, revision: 1, isActive: true, createdBySubjectId: subjectId, createdAt, updatedAt: createdAt }]
  let activeSessions = 2
  function handle(path: string, input: Input, method: string): { status: number, body: unknown } | undefined {
    switch (path) {
      case '/core/platform-users': {
        if (method === 'GET')
          return success(users)
        const reader = { ...users[0]!, id: 'operator-reader', subjectId: 'subject-reader', email: String(input.email), permissions: input.permissions as string[] }
        users.push(reader)
        return success(reader)
      }
      case '/core/platform/operators/update': {
        const user = users.find(user => user.id === input.id)
        if (!user || input.revision !== user.revision)
          return conflict
        user.revision++
        Object.assign(user, { isActive: input.active, permissions: input.permissions })
        return success(user)
      }
      case '/core/school-administration/support/list':
        return success(list(cases.map(row => ({ ...row, replies: replies.filter(reply => !reply.internal) })), input))
      case '/core/school-administration/support/grants': return success(list(grants, input))
      case '/core/school-administration/support/decide-access': {
        const row = grants.find(grant => grant.id === input.id)
        if (!row || row.revision !== input.revision)
          return conflict
        row.status = input.decision === 'approve' ? 'approved' : 'revoked'
        row.approvedAt = createdAt
        row.revision = Number(row.revision) + 1
        return success(row)
      }
      case '/core/platform/support/read': {
        const grant = grants.find(item => item.id === input.grantId)
        if (grant?.status !== 'approved')
          return { status: 403, body: { code: 'forbidden', message: 'Access denied' } }
        const school = data.schools.find(item => item.id === grant.schoolId)!
        return success({ schoolId: school.id, action: input.action, summary: { name: school.name, country: school.country, city: school.city }, structure: null, onboarding: null })
      }
      case '/core/platform/support/list': return success(list(cases, input))
      case '/core/platform/support/grants': return success(list(grants, input))
      case '/core/school-administration/support/create':
        input = { ...input, schoolId: data.provision.schoolId }
        return handle('/core/platform/support/create', input, method)
      case '/core/platform/support/create': {
        const { schoolId, subject, description } = input
        const row = { id: 'support-case', revision: 1, schoolId, subject, description, assigneeId: null, priority: 'normal', status: 'open', createdBy: actorId, replies, createdAt, updatedAt: createdAt }
        cases.push(row)
        data.attention.support = cases.length
        return success(row)
      }
      case '/core/school-administration/support/reply':
        return handle('/core/platform/support/reply', { ...input, internal: false }, method)
      case '/core/platform/support/reply': {
        const row = cases.find(item => item.id === input.id)
        if (!row || row.revision !== input.revision)
          return conflict
        replies.push({ id: `reply-${replies.length}`, authorId: actorId, createdAt, text: input.text, internal: input.internal })
        row.revision = Number(row.revision) + 1
        return success(row)
      }
      case '/core/platform/support/request-access': {
        const row = cases.find(item => item.id === input.caseId)
        if (!row)
          return conflict
        const grant = { id: 'grant', revision: 1, schoolId: row.schoolId, caseId: row.id, actions: input.actions, status: 'requested', createdAt, expiresAt, operatorId: actorId, approvedAt: null, ownerSubjectId: 'subject-owner' }
        grants.push(grant)
        return success(grant)
      }
      case '/core/platform/operations/list': return success(list([], input))
      case '/core/platform/notification-deliveries/list': return success({ items: [{ ...delivery, detail: 'full', channels: [] }] })
      case '/core/platform/notification-deliveries/inspect':
        if (input.deliveryId !== delivery.id)
          throw new Error('Unknown notification delivery')
        return success({ delivery, detail: 'full', contactsMasked: true, channels: [] })
      case '/core/platform/accounts/inspect':
        return success({ subjectId: 'customer', email: input.email, status: 'active', identifiers: [], totpEnabled: false, activeSessions, linkedSchoolIds: ['browser-school'] })
      case '/core/platform/accounts/revoke-sessions': {
        activeSessions = 0
        audit.push({ id: 'event', actorId, schoolId: null, action: 'platform.accounts.revoke-sessions', resourceType: 'account', resourceId: input.subjectId, reason: input.reason, outcome: 'success', createdAt })
        return success({ eventId: 'event', auditProjectionPending: false })
      }
      case '/core/platform/activity/list': return success(list(audit, input))
    }
  }
  return { handle, reader: () => users[1] }
}
