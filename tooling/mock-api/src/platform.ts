type Input = Record<string, unknown>
const createdAt = '2026-12-13T12:00:00.000Z'
const conflict = { status: 409, body: { code: 'ADMIN_REVISION_CONFLICT', message: 'Conflict' } }
const result = (body: unknown) => ({ status: 200, body })

export function directoryHandlers(list: (items: unknown[], input: Input) => unknown) {
  const organizations = new Map<string, Input>()
  const integrations = new Map<string, Input>()
  let ordinal = 0
  const credential = (row: Input) => result({ ...row, apiKey: `synthetic-credential-test-only-${++ordinal}` })
  return (path: string, input: Input, schools: (typeof import('./fixtures/school.json').schools)) => {
    const id = String(input.id)
    switch (path) {
      case '/core/platform/organizations/save': {
        const previous = organizations.get(id)
        if (input.revision !== (previous?.revision ?? 0))
          return conflict
        const row = { ...input.organization as Input, id, createdAt, revision: Number(input.revision) + 1 }
        organizations.set(id, row)
        return result(row)
      }
      case '/core/platform/organizations/list': {
        const ids = input.ids
        return result(list([...organizations.values()].filter(row => !Array.isArray(ids) || ids.includes(row.id)), input))
      }
      case '/core/platform/schools/lookup':
        return result(list(schools.filter(s => !input.id || s.id === input.id)
          .map(({ id, name, shortName, city, country }) => ({ id, name, shortName, city, country })), input))
      case '/core/platform/schools/list':
      case '/core/platform/schools/with-organizations': {
        const items = schools.filter(s => (input.active === undefined || input.active === s.policy.active)
          && (input.organizationId === undefined || input.organizationId === s.policy.organizationId))
        return result(list(path.endsWith('/list') ? items : items.map(s => ({ ...s, organization: organizations.get(String(s.policy.organizationId)) ?? null })), input))
      }
      case '/core/platform/schools/update': {
        const school = schools.find(s => s.id === input.schoolId)
        if (!school || school.revision !== input.revision)
          return conflict
        school.revision++
        Object.assign(school.policy, { active: input.active, reason: input.reason, organizationId: input.organizationId })
        Object.assign(school.effective, { active: input.active, revision: school.revision })
        return result(school)
      }
      case '/core/authorization/permission-catalog':
        return result({ items: [{ permission: 'SCHOOL_STRUCTURE_READ', scopePolicy: { mode: 'none' }, staffAssignable: true, serviceAccountAssignable: true, s2sAccess: 'read', assignmentTargets: [], humanOnly: false, minimumAssurance: 'standard' }] })
      case '/core/platform/integrations/list': return result(list([...integrations.values()], input))
      case '/core/platform/integrations/create': {
        const { schoolId, clientId, accessClass, actionScopes, expiresAt } = input
        const row = { id: `integration-${++ordinal}`, schoolId, clientId, accessClass, actionScopes, ...(expiresAt ? { expiresAt } : {}), revision: 1, keyPrefix: 'test', createdBySubjectId: 'subject-admin', createdAt, requestCount: 0, failureCount: 0, isActive: true, sparkManaged: false }
        integrations.set(row.id, row)
        return credential(row)
      }
      case '/core/platform/integrations/update':
      case '/core/platform/integrations/rotate':
      case '/core/platform/integrations/revoke': {
        const row = integrations.get(id)
        if (!row || row.revision !== input.revision)
          return conflict
        row.revision = Number(row.revision) + 1
        if (path.endsWith('/rotate'))
          return credential(row)
        if (path.endsWith('/revoke'))
          Object.assign(row, { isActive: false, revokedAt: createdAt })
        else Object.assign(row, { accessClass: input.accessClass, actionScopes: input.actionScopes, expiresAt: input.expiresAt ?? undefined })
        return result(row)
      }
    }
  }
}
