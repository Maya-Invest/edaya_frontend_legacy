import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport, testClock } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classGroupId, classroom, schoolId } from './classroom'

const contract = createContract()
const origin = 'http://127.0.0.1:9999'
const periodId = '00000000-0000-4000-8000-000000000005'
const assessmentId = 'asm-quiz'
const record = '/core/commands/record-assessment-result'
const submit = '/core/commands/submit-assessment-marks'
const review = '/core/queries/get-assessment-marks-review'
const generate = '/core/commands/generate-report-card-result'
const publish = '/core/commands/publish-report-card-result'

function gradebook() {
  const clock = testClock()
  const handle = classroom()
  const post = (path: string, input: object, status = 200) => {
    const check = contract('POST', new URL(path, origin), input)
    const response = handle(path, input)
    expect(response.status).toBe(status)
    check(status, response.body)
    return structuredClone(response.body)
  }
  const studentId = clock.id()
  const now = new Date(clock.now()).toISOString()
  post('/core/commands/register-student', { id: studentId, requestId: studentId, schoolId, firstName: 'Noa', lastName: 'Diop' })
  post('/core/commands/enroll-student', { id: `enr-${studentId}`, studentId, classGroupId, createdAt: now })
  const classSubjectId = 'geometry-6'
  post('/core/commands/set-class-subject-offered', { classSubjectId, expectedParticipationRevision: 1, isOffered: true })
  post('/core/commands/create-assessment', {
    id: assessmentId,
    classSubjectId,
    classGroupId,
    periodId,
    title: 'Angles',
    kind: 'quiz',
    maxScore: 20,
    startsAt: '2026-12-14T09:00:00Z',
    endsAt: '2026-12-14T10:00:00Z',
    dueAt: null,
    lessonSessionId: null,
    attachments: [],
  })
  const mark = { id: clock.id(), studentId, assessmentId, requestId: clock.id(), score: 16, designation: 'scored' as const, expectedRevision: 0, expectedGradingRevision: 2 }
  const submission = { assessmentId, requestId: clock.id(), expectedRevision: 1, expectedGradingRevision: 2 }
  const id = `rcr-${studentId}-${periodId}`
  const draft = { id, studentId, periodId, generatedAt: now }
  const publication = { id, studentId, periodId, reviewedGradingRevision: 2, reviewedDraftVersion: 1, reviewedReportConfigurationRevision: 3, publishedAt: now }
  return { post, mark, submission, draft, publication }
}

test('grade entry, submission, review, report generation and publication preserve command payloads and revisions', async () => {
  const { post, mark, submission, draft, publication } = gradebook()
  const paths = [record, submit, review, generate, publish]
  const inputs = [mark, submission, { assessmentId }, draft, publication]
  const transport = recordingTransport(paths.map((path, i) => post(path, inputs[i]!)))
  const client = createSchoolClient(transport)
  expect(await client.commands.recordAssessmentResult(mark)).toMatchObject({ score: 16, studentId: mark.studentId })
  expect(await client.commands.submitAssessmentMarks(submission)).toMatchObject({ marksRevision: 2, marksStatus: 'submitted' })
  expect(await client.queries.getAssessmentMarksReview({ assessmentId })).toMatchObject({ missingStudentIds: [], results: [{ id: mark.id, score: 16 }] })
  expect(await client.commands.generateReportCardResult(draft)).toMatchObject({ id: draft.id, version: 1, status: 'draft' })
  expect(await client.commands.publishReportCardResult(publication)).toMatchObject({ id: draft.id, version: 2, status: 'published' })
  expect(transport.requests.map(({ path, method, body }) => ({ path, method, body }))).toEqual(
    paths.map((path, i) => ({ path, method: 'POST', body: inputs[i] })),
  )
})

test('stale grades and unreviewed report revisions cannot replace accepted results or affect another classroom', () => {
  const { post, mark, submission, draft, publication } = gradebook()
  const other = gradebook()
  post(record, mark)
  post(record, { ...mark, score: 1 }, 409)
  post(submit, submission)
  post(submit, submission, 409)
  expect(post(review, { assessmentId })).toMatchObject({ results: [{ score: 16 }] })
  expect(other.post(review, { assessmentId })).toMatchObject({ results: [], missingStudentIds: [mark.studentId] })
  post(generate, draft)
  for (const field of ['reviewedGradingRevision', 'reviewedReportConfigurationRevision', 'reviewedDraftVersion'])
    post(publish, { ...publication, [field]: 9 }, 409)
  expect(post(publish, publication)).toMatchObject({ version: 2, status: 'published' })
})
