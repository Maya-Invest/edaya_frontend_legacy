import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { entities } from './entities'

type Input = Record<string, unknown>
type Lesson = Input & { id: string, scheduleId: string, sessionNote: string | null }
const ok = (body: unknown): Reply => ({ status: 200, body: structuredClone(body) })
const conflict = (): Reply => ({ status: 409, body: { code: 'conflict', message: 'conflict' } })

export function timetableHandlers(scope: typeof fixture, offering: { id: string, isOffered: boolean }, subject: Input) {
  const { id: classGroupId, schoolId, academicYearId, name } = scope.classes[0]!
  const classSubjectId = offering.id
  const schedules = new Map<string, Input>()
  const lessons = new Map<string, Lesson>()
  const revisions = new Map<string, number>()
  return (path: string, input: Input): Reply | undefined => {
    if (path.startsWith('/core/entities/lesson-sessions/') && !path.endsWith('/list')) {
      const lesson = lessons.get(decodeURIComponent(path.split('/').at(-1)!))
      if (lesson)
        return ok(lesson)
    }
    switch (path) {
      case '/core/queries/get-class-timetable-workspace': {
        if (input.classGroupId !== classGroupId || input.academicYearId !== academicYearId)
          throw new Error('Unexpected timetable scope')
        const lessonSessionsRaw = [...lessons.values()]
        return ok({
          lessonSessionsRaw,
          schedulesRaw: [...schedules.values()],
          classSubjectsRaw: [offering],
          subjectsRaw: [subject],
          timetableEventsRaw: lessonSessionsRaw.map(({ id, startsAt, endsAt, displayLabel, status }) => ({
            id,
            lessonSessionId: id,
            title: displayLabel,
            classGroupId,
            classSubjectId,
            kind: 'lesson',
            status,
            startsAt,
            endsAt,
          })),
          categoryNameById: { 'category-science': 'Scientifique' },
          calendarEventsRaw: [],
          homeworkAssessmentsRaw: [],
          staffAssignmentsRaw: [],
          teacherAssignmentsRaw: [],
          resourceAssignmentsRaw: [],
          staffMembersRaw: [],
          teachersRaw: [],
          resourcesRaw: [],
          subjectMattersRaw: [],
        })
      }
      case '/core/commands/create-schedule': {
        if (input.classGroupId !== classGroupId || input.schoolId !== schoolId || input.classSubjectId !== classSubjectId || !offering.isOffered || input.isRecurring || !input.specificDate || typeof input.id !== 'string')
          throw new Error('Unexpected one-off lesson plan')
        if (!schedules.has(input.id))
          schedules.set(input.id, structuredClone(input))
        return ok(schedules.get(input.id))
      }
      case '/core/commands/materialize-schedule': {
        const scheduleId = String(input.scheduleId)
        const schedule = schedules.get(scheduleId)
        if (!schedule)
          throw new Error('Unknown schedule')
        const { specificDate, title, startTime, endTime } = schedule
        const id = `${scheduleId}:${specificDate}`
        if (!lessons.has(id)) {
          lessons.set(id, {
            id,
            schoolId,
            classGroupId,
            classSubjectId,
            scheduleId,
            timetableGenerated: false,
            timetableTeacherIds: [],
            status: 'pending',
            isException: false,
            displayLabel: title,
            sessionNote: null,
            startsAt: `${specificDate}T${startTime}:00.000Z`,
            endsAt: `${specificDate}T${endTime}:00.000Z`,
          })
        }
        return ok([lessons.get(id)])
      }
      case '/core/entities/lesson-sessions/list': return ok(entities([...lessons.values()], input))
      case '/core/entities/calendar-events/list':
      case '/core/entities/class-subject-matters/list':
      case '/core/entities/class-subject-progress/list': return ok([])
      case '/core/queries/get-class-subject-roster':
        if (input.classSubjectId === classSubjectId)
          return ok({ classSubjectId, at: input.at, revision: 1, count: 0, basis: 'current_selection', periods: [], students: [], enrollments: [] })
        break
      case '/core/queries/get-teacher-workflow-state':
      case '/core/commands/save-teacher-logbook': {
        const proposal = input.proposal as Input
        if (proposal?.workflow !== 'logbook')
          return
        const targetId = String(proposal.targetId)
        const lesson = lessons.get(targetId)
        if (!lesson || !Array.isArray(proposal.progress) || proposal.progress.length)
          throw new Error('Unexpected lesson logbook target')
        const version = revisions.get(targetId) ?? 0
        if (path.endsWith('get-teacher-workflow-state')) {
          const official = { workflow: 'logbook', formatVersion: 2, targetId, sessionNote: lesson.sessionNote, progress: [] }
          return ok({ version, official, locked: false, context: { className: name, teacherName: 'Sam', students: [] }, history: [], corrections: [], consequences: [] })
        }
        if (input.expectedVersion !== version)
          return conflict()
        revisions.set(targetId, version + 1)
        lesson.sessionNote = proposal.sessionNote as string | null
        return ok({ schoolId, workflow: 'logbook', targetId, version: version + 1, locked: false, payload: proposal, history: [] })
      }
    }
  }
}
