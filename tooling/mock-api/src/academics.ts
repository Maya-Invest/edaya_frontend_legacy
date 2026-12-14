import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { calendarHandlers } from './calendar'
import { entities } from './entities'
import { gradingHandlers } from './grading'
import { timetableHandlers } from './timetable'

type Input = Record<string, unknown>
const ok = (body: unknown): Reply => ({ status: 200, body })

export function academicHandlers(scope: typeof fixture, roster: Parameters<typeof gradingHandlers>[2]) {
  const group = scope.classes[0]!
  const { schoolId, academicYearId, gradeLevelId } = group
  const category = { schoolId, id: 'category-science', name: 'Scientifique' }
  const subject = { id: 'subject-geometry', name: 'Geometry', categoryId: category.id, schoolId, academicYearId, gradeLevelId, coefficient: 1, isOptional: true }
  const offering = { id: 'geometry-6', classGroupId: group.id, subjectId: subject.id, participationRevision: 1, isOffered: false }
  const assessments = new Map<string, Input>()
  const calendar = calendarHandlers(scope)
  const timetable = timetableHandlers(scope, offering, subject)
  const grading = gradingHandlers(scope, assessments, roster)
  function editor(input: Input) {
    if (input.classGroupId !== group.id)
      throw new Error('Unknown classroom')
    return { classSubjectsRaw: [offering], subjectsRaw: [subject] }
  }

  return (path: string, input: Input, headers: Headers): Reply | undefined => {
    const year = headers.get('x-academic-year-id')
    const active = !year || year === academicYearId
    if (active) {
      const reply = calendar(path, input) ?? grading.handle(path, input) ?? timetable(path, input)
      if (reply)
        return reply
    }
    switch (path) {
      case `/core/entities/class-groups/${group.id}`: return ok(group)
      case '/core/commands/update-class-group-configuration': {
        const { classGroupId, ...changes } = input
        if (!active || classGroupId !== group.id)
          throw new Error('Unknown classroom')
        Object.assign(group, changes)
        return ok(group)
      }
      case '/core/entities/class-subjects/list': return ok(entities(active ? [offering] : [], input))
      case '/core/entities/subjects/list': return ok(entities(active ? [subject] : [], input))
      case '/core/entities/subject-matters/list': return ok([])
      case '/core/entities/subject-categories/list': return ok(entities([category], input))
      case '/core/queries/get-class-teaching-workspace':
        return ok({ ...editor(input), categoryNameById: { [category.id]: category.name }, subjectMattersRaw: [], teacherAssignmentsRaw: [], teachersRaw: [], staffMembersRaw: [], staffAssignmentsRaw: [] })
      case '/core/commands/set-class-subject-offered':
        if (!active || input.classSubjectId !== offering.id || typeof input.isOffered !== 'boolean')
          throw new Error('Unknown class subject')
        if (input.expectedParticipationRevision !== offering.participationRevision)
          return { status: 409, body: { code: 'SUBJECT_REVISION_CONFLICT', message: 'The offering changed' } }
        offering.isOffered = input.isOffered
        offering.participationRevision++
        return ok(offering)
      case '/core/queries/get-assessment-editor-context': {
        const assessmentsRaw = [...assessments.values()].filter(row => active && row.periodId === input.periodId)
        const classSize = roster().length
        return ok({ ...editor(input), assessmentsRaw, classSize, markResults: assessmentsRaw.map(row => ({ assessmentId: row.id, rosterCount: classSize, results: grading.marks(row.id) })) })
      }
      case '/core/commands/create-assessment': {
        if (!active || !offering.isOffered || input.classGroupId !== group.id || input.classSubjectId !== offering.id || !input.periodId || typeof input.id !== 'string')
          throw new Error('Unexpected assessment context')
        if (!assessments.has(input.id))
          assessments.set(input.id, { ...input, marksStatus: 'draft', marksRevision: 0, marksReview: { rosterStudentIds: roster().map(row => row.id), markEditorSubjectIds: {}, editedBySubjectIds: [], history: [] } })
        return ok(assessments.get(input.id))
      }
    }
  }
}
