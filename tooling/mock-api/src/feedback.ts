import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'

const time = '2026-12-13T12:00:00.000Z'
const ok = (body: unknown): Reply => ({ status: 200, body: structuredClone(body) })

// Precomputed, anonymous results. The server owns eligibility and suppression rules.
export function feedbackHandlers(scope: typeof fixture) {
  const { id: classGroupId, name: className, academicYearId } = scope.classes[0]!
  const id = 'term-review'
  const title = 'Family review'
  const templateId = 'teaching'
  const templateTitle = 'Teaching and learning'
  const targetId = 'review-maths'
  const question = { id: 'clarity', label: 'Clarity of explanations', order: 0 }
  const counts = { eligibleSlotCount: 20, completedSlotCount: 12 }
  const assignment = { classGroupId, classSubjectId: 'maths-class', teacherId: 'teacher-ada', subjectId: 'maths' }
  const target = {
    ...assignment,
    ...counts,
    id: targetId,
    campaignId: id,
    teacherAssignmentId: 'assignment-ada',
    classNameSnapshot: className,
    subjectNameSnapshot: 'Mathematics',
    teacherNameSnapshot: 'Ms. Ada',
    commentCount: 1,
    hasSnapshot: true,
    canModerate: true,
    themeDraft: '',
  }
  let status = 'open'
  function row() {
    return {
      id,
      title,
      templateTitle,
      academicYearId,
      status,
      ...counts,
      allowComment: true,
      academicPeriodId: null,
      classCount: 1,
      targetCount: 1,
      opensAt: time,
      closesAt: null,
      publishedAt: ['published', 'archived'].includes(status) ? time : null,
    }
  }
  function campaign() {
    const current = row()
    return {
      ...current,
      academicPeriodId: undefined,
      closesAt: undefined,
      publishedAt: current.publishedAt ?? undefined,
      templateId,
      classGroupIds: [classGroupId],
      createdAt: time,
      updatedAt: time,
      openedAt: time,
    }
  }
  return (path: string, input: Record<string, unknown>): Reply | undefined => {
    switch (path) {
      case '/core/staff/feedback/history': {
        const matches = input.academicYearId === academicYearId && (!input.status || input.status === status)
          && title.toLowerCase().includes(String(input.q ?? '').toLowerCase())
        return ok({ items: matches ? [row()] : [], total: matches ? 1 : 0, nextCursor: null })
      }
      case '/core/staff/feedback/options':
        return ok({ templates: [], classGroups: [] })
      case '/core/queries/get-family-feedback-campaign':
        if (input.id === id)
          return ok({ ...campaign(), templateSnapshot: { templateId, title: templateTitle, allowComment: true, questions: [question] }, targets: [target] })
        break
      case '/core/queries/list-family-feedback-comments':
        if (input.campaignId === id && input.targetId === targetId)
          return ok({ campaignId: id, targetId, comments: [{ id: 'comment', comment: 'Worked examples helped us practise at home.', createdAt: time }] })
        break
      case '/core/queries/get-family-feedback-aggregate-review':
        if (input.campaignId === id && status !== 'open') {
          return ok({
            campaignId: id,
            status,
            allowComment: true,
            targets: [{
              ...assignment,
              ...counts,
              targetId,
              className,
              subjectName: target.subjectNameSnapshot,
              teacherName: target.teacherNameSnapshot,
              responseRate: 0.6,
              overallSuppressed: false,
              themes: target.themeDraft,
              questions: [{ questionId: question.id, questionLabel: question.label, suppressed: false, nScored: 12, nCannotAssess: 0, distribution: { 1: 0, 2: 1, 3: 2, 4: 4, 5: 5 } }],
            }],
          })
        }
        break
      case '/core/commands/save-family-feedback-theme-draft':
        if (status === 'closed' && input.campaignId === id && input.targetId === targetId && typeof input.themeDraft === 'string') {
          target.themeDraft = input.themeDraft
          return ok(target)
        }
        break
      case '/core/commands/close-family-feedback-campaign':
      case '/core/commands/publish-family-feedback-campaign':
      case '/core/commands/archive-family-feedback-campaign': {
        const transition = { open: ['close', 'closed'], closed: ['publish', 'published'], published: ['archive', 'archived'] }[status]
        if (input.id !== id || !transition || path !== `/core/commands/${transition[0]}-family-feedback-campaign`)
          break
        status = transition[1]!
        return ok(campaign())
      }
      default: return undefined
    }
    throw new Error('Unexpected family feedback selection or transition')
  }
}
