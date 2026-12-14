import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { entities } from './entities'

type Input = Record<string, unknown>
const ok = (body: unknown): Reply => ({ status: 200, body: structuredClone(body) })

export function incidentHandlers(scope: typeof fixture, students: Input[]) {
  const schoolId = scope.provision.schoolId
  const incidents: Input[] = []
  const links: Input[] = []
  const staff = scope.staff.id
  return (path: string, input: Input): Reply | undefined => {
    const row = incidents.find(item => item.id === input.incidentId)
    switch (path) {
      case '/core/entities/incidents/list': return ok(entities(incidents, input))
      case '/core/entities/student-incident-involvements/list': return ok(entities(links, input))
      case '/core/entities/disciplinary-actions/list':
      case '/core/entities/student-disciplinary-actions/list': return ok([])
      case '/core/queries/get-incident-sanctions': return ok({ sanctions: [], actions: [] })
      case '/core/commands/record-incident': {
        if (input.schoolId !== schoolId || !input.id || incidents.some(item => item.id === input.id))
          throw new Error('Unexpected incident or school')
        const created = { ...input, reporterId: staff, status: 'open' }
        incidents.push(created)
        return ok(created)
      }
      case '/core/commands/add-student-involvement':
        if (!row || !students.some(student => student.id === input.studentId) || links.some(item => item.id === input.id))
          throw new Error('Expected a new involvement for this student')
        links.push(input)
        return ok(input)
      case '/core/commands/update-incident': {
        if (!row || row.status !== 'open')
          throw new Error('Expected an open incident')
        const { incidentId, ...patch } = input
        Object.assign(row, patch)
        return ok(row)
      }
      case '/core/commands/resolve-incident-with-outcomes': {
        const involvement = links.find(item => item.incidentId === input.incidentId)
        const selected = Array.isArray(input.involvedStudents) ? input.involvedStudents : []
        if (!row || row.status !== 'open' || !involvement || selected.length !== 1 || selected[0].id !== involvement.id || selected[0].studentId !== involvement.studentId || input.sanctions)
          throw new Error('Expected one linked student and no disciplinary action')
        Object.assign(involvement, selected[0])
        Object.assign(row, { status: 'resolved', resolutionNotes: input.resolutionNotes, resolvedAt: '2026-12-13T12:00:00.000Z', resolvedByStaffId: staff })
        return ok({ incident: row, involvements: [involvement], sanctions: [] })
      }
      default: {
        const record = incidents.find(item => path === `/core/entities/incidents/${item.id}`)
        if (record)
          return ok(record)
      }
    }
  }
}
