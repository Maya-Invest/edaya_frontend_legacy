import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { entities } from './entities'

type Input = Record<string, unknown>
const ok = (body: unknown): Reply => ({ status: 200, body })

/** This fixture models one invited colleague with a school-wide staff read profile. */
export function staffDirectory(scope: typeof fixture) {
  const schoolId = scope.provision.schoolId
  const profile = { id: 'directory', schoolId, name: 'Read-only roster', permissions: ['STAFF_READ'] }
  const catalog = {
    permission: 'STAFF_READ',
    scopePolicy: { mode: 'none' },
    staffAssignable: true,
    serviceAccountAssignable: false,
    s2sAccess: 'none',
    assignmentTargets: [],
    humanOnly: true,
    minimumAssurance: 'standard',
  }
  const members: Input[] = [scope.staff]
  const bindings: Input[] = []
  const grants: Input[] = []
  function handle(path: string, input: Input, headers: Headers): Reply | undefined {
    const year = headers.get('x-academic-year-id')
    const detail = members.find(row => path === `/core/entities/staff-members/${row.id}`)
    if (detail)
      return ok(detail)
    switch (path) {
      case '/core/directory/staff': {
        const offset = Number(input.offset ?? 0)
        const q = String(input.q ?? '').trim().toLowerCase()
        const rows = members.filter(row => [row.firstName, row.lastName, row.email].join(' ').toLowerCase().includes(q))
        const staff = rows.slice(offset, offset + Number(input.limit ?? 50))
        return ok({ total: rows.length, staff, assignments: [], classGroups: scope.classes, subjects: [], classSubjects: [], ownerSubjectId: scope.staff.subjectId })
      }
      case '/core/authorization/permission-catalog': return ok({ items: [catalog] })
      case '/core/authorization/scope/render': {
        const items = input.items as { permission: string, scopes: Input[] }[]
        if (items.some(item => item.permission !== catalog.permission || item.scopes.some(value => value.kind !== 'school')))
          throw new Error('Unexpected permission scope')
        return ok({ items: items.map(item => ({ permission: item.permission, scopes: item.scopes.map(value => ({ scope: value, label: 'School', missing: false })) })) })
      }
      case '/core/entities/staff-permission-profiles/list': return ok(entities([profile], input))
      case '/core/entities/staff-members/list': return ok(entities(members, input))
      case '/core/entities/staff-permission-assignments/list': return ok(entities(grants, input))
      case '/core/entities/staff-permission-profile-bindings/list': return ok(entities(bindings, input))
      case '/core/entities/staff-manual-permission-assignments/list':
      case '/core/entities/staff-permission-scope-defaults/list':
      case '/core/entities/staff-assignments/list':
      case '/core/entities/staff-roles/list': return ok([])
      case '/core/commands/register-staff-member': {
        const { requestId, sendAccountInvitation, ...row } = input
        if (!requestId || !row.id || row.schoolId !== schoolId || !row.email || !sendAccountInvitation)
          throw new Error('Expected an invited staff member in this school')
        const previous = members.find(member => member.id === row.id)
        if (previous)
          return ok(previous)
        members.push(row)
        scope.counts.staffCount = members.length
        return ok(row)
      }
      case '/core/commands/apply-staff-permission-profile': {
        const { staffId, profileId, academicYearId, customScopes, useDefaultScopes } = input
        if (!members.slice(1).some(member => member.id === staffId) || profileId !== profile.id
          || !scope.academic.years.some(row => row.id === academicYearId) || (year && year !== academicYearId)) {
          throw new Error('Unknown staff member, year or permission profile')
        }
        const id = ['binding', staffId, academicYearId].join('-')
        const binding = { id, staffId, profileId, schoolId, academicYearId, customScopes: customScopes ?? [], useDefaultScopes, warnings: [], sortOrder: 0 }
        if (!input.previewOnly && !bindings.some(row => row.id === id)) {
          bindings.push(binding)
          grants.push({ id: `grant-${id}`, schoolId, staffId, academicYearId, permission: catalog.permission, status: 'active', sourceProfileId: profileId, sourceProfileBindingId: id, scopes: [{ kind: 'school' }] })
        }
        return ok({ ...binding, resolution: { changes: [], warnings: [] } })
      }
    }
  }
  return {
    handle,
    invited: () => members[1],
    permissions: (year: string) => grants.filter(row => row.staffId === members[1]?.id && row.academicYearId === year).map(({ permission, scopes }) => ({ permission, scopes, source: 'assignment' })),
  }
}
