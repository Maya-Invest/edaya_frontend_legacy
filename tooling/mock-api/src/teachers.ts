import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { entities } from './entities'

type Input = Record<string, unknown>
const ok = (body: unknown): Reply => ({ status: 200, body })

export function teacherHandlers(scope: typeof fixture) {
  const teachers: Input[] = []
  const assignments: Input[] = []
  const schoolId = scope.provision.schoolId
  return (path: string, input: Input, headers: Headers): Reply | undefined => {
    const year = headers.get('x-academic-year-id')
    const current = assignments.filter(row => !year || row.academicYearId === year)
    const record = teachers.find(row => path === `/core/entities/teachers/${row.id}`)
    if (record)
      return ok(record)
    switch (path) {
      case '/core/commands/register-teacher': {
        const { requestId, ...teacher } = input
        if (!requestId || !teacher.id || teacher.schoolId !== schoolId)
          throw new Error('Invalid teacher registration')
        const previous = teachers.find(row => row.id === input.id)
        if (previous)
          return ok(previous)
        teachers.push(teacher)
        scope.counts.teacherCount = teachers.length
        return ok(teacher)
      }
      case '/core/directory/teachers': {
        const offset = Number(input.offset ?? 0)
        const q = String(input.q ?? '').trim().toLowerCase()
        const matches = teachers.filter(row => [row.firstName, row.lastName, row.identifier].join(' ').toLowerCase().includes(q))
        const page = matches.slice(offset, offset + Number(input.limit ?? 50))
        return ok({ total: matches.length, teachers: page, assignmentCounts: Object.fromEntries(page.map(row => [row.id, current.filter(link => link.teacherId === row.id).length])) })
      }
      case '/core/commands/assign-teacher': {
        if (!teachers.some(row => row.id === input.teacherId) || !scope.classes.some(row => row.id === input.classGroupId && row.academicYearId === input.academicYearId)
          || (year && input.academicYearId !== year)) {
          throw new Error('Unknown teacher or class in this school year')
        }
        const previous = assignments.find(row => row.id === input.id)
        if (previous)
          Object.assign(previous, input)
        else assignments.push(input)
        return ok(input)
      }
      case '/core/entities/teachers/list': return ok(entities(teachers, input))
      case '/core/entities/teacher-assignments/list': return ok(entities(current, input))
      case '/core/entities/teacher-academic-year-profiles/list':
      case '/core/entities/academic-disciplines/list':
      case '/core/entities/teacher-unavailabilities/list': return ok([])
      case '/core/queries/get-teacher-timetable': {
        const { teacherId, startDate, endDate } = input
        const assignment = current.find(row => row.teacherId === teacherId && row.kind === 'homeroom')
        const events = assignment && String(startDate) <= '2026-12-14' && String(endDate) >= '2026-12-14'
          ? [{
              id: 'meeting',
              lessonSessionId: 'meeting',
              kind: 'lesson',
              classGroupId: assignment.classGroupId,
              title: 'Class meeting',
              startsAt: '2026-12-14T09:00:00Z',
              endsAt: '2026-12-14T10:00:00Z',
              status: 'pending',
              timetableTeacherIds: [teacherId],
            }]
          : []
        return ok({ teacherId, startDate, endDate, events })
      }
    }
  }
}
