import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { entities } from './entities'

type Input = Record<string, unknown>
type Pupil = Pick<Input, 'id' | 'firstName' | 'lastName'>
const ok = (body: unknown): Reply => ({ status: 200, body: structuredClone(body) })
const conflict = (): Reply => ({ status: 409, body: { code: 'conflict', message: 'conflict' } })

export function gradingHandlers(scope: typeof fixture, assessments: Map<string, Input>, roster: () => Pupil[]) {
  const { id: classGroupId, schoolId, academicYearId, gradeLevelId } = scope.classes[0]!
  const gradingPolicy = {
    academicYearId,
    revision: 2,
    status: 'completed',
    scale: { id: 'scale', schoolId, name: 'Scale', minScore: 0, maxScore: 20, decimalPlaces: 2, roundingMode: 'nearest', intervalConvention: 'continuous', revision: 1, isDefault: true, ranges: [{ id: 'pass', letter: 'A', minScore: 10, maxScore: 20 }] },
  }
  const results = new Map<string, Input>()
  const reports = new Map<string, Input>()
  const marks = (id: unknown) => [...results.values()].filter(row => row.assessmentId === id)
  const reportsFor = (period: unknown) => [...reports.values()].filter(row => row.periodId === period)
  function rosterPage(input: Input) {
    if (input.classGroupId !== classGroupId)
      throw new Error('Unexpected report class')
    const rows = roster().map((pupil) => {
      const report = reportsFor(input.periodId).find(row => row.studentId === pupil.id)
      return {
        studentId: pupil.id,
        studentName: `${pupil.firstName} ${pupil.lastName}`,
        photoUrl: null,
        report: report ? { id: report.id, status: report.status, hasComment: false, overallAverage: report.overallAverage, grading: report.grading, rank: 1, classSize: 1 } : null,
      }
    }).filter(row => (!input.status || input.status === (row.report?.status ?? 'none')) && row.studentName.toLowerCase().includes(String(input.q ?? '').toLowerCase()))
    const totals = { generatedCount: rows.filter(row => row.report).length, publishedCount: rows.filter(row => row.report?.status === 'published').length, commentFilledCount: 0, remainingFields: 0 }
    return { items: rows, totals, matchedPupils: rows.length, missingValues: false, missingGrading: false, nextCursor: null }
  }
  function handle(path: string, input: Input): Reply | undefined {
    if (path.startsWith('/core/entities/results/') && !path.endsWith('/list')) {
      const result = reports.get(decodeURIComponent(path.split('/').at(-1)!))
      if (result)
        return ok(result)
    }
    switch (path) {
      case '/core/entities/results/list': return ok(entities([...reports.values()], input))
      case '/core/entities/assessment-results/list': return ok(entities([...results.values()], input))
      case '/core/entities/assessments/list': return ok(entities([...assessments.values()], input))
      case '/core/commands/record-assessment-result':
      case '/core/commands/submit-assessment-marks':
      case '/core/queries/get-assessment-marks-review': {
        const assessment = assessments.get(String(input.assessmentId))
        if (!assessment)
          throw new Error('Unknown assessment')
        const students = roster()
        const recorded = marks(assessment.id)
        const submitted = assessment.marksStatus === 'submitted'
        if (path.endsWith('/get-assessment-marks-review')) {
          const missingStudentIds = students.filter(row => !recorded.some(mark => mark.studentId === row.id)).map(row => row.id)
          return ok({ assessment, students, gradingPolicy, results: recorded, missingStudentIds, publishedResultIds: [], corrections: [], allowedActions: { submit: !submitted && !missingStudentIds.length, requestCorrection: submitted } })
        }
        if (submitted || input.expectedRevision !== assessment.marksRevision || input.expectedGradingRevision !== gradingPolicy.revision)
          return conflict()
        if (path.endsWith('/submit-assessment-marks')) {
          assessment.marksStatus = 'submitted'
          assessment.marksRevision = Number(assessment.marksRevision) + 1
          return ok(assessment)
        }
        if (!students.some(row => row.id === input.studentId) || typeof input.id !== 'string')
          throw new Error('Unknown grade target')
        const { id, studentId, assessmentId, score, designation } = input
        const result = { id, assessmentId, studentId, score, designation, revision: 1, originalEntry: { kind: 'numeric', value: score, maximum: 20 } }
        results.set(id, result)
        assessment.marksRevision = Number(assessment.marksRevision) + 1
        return ok(result)
      }
      case '/core/reports/class-roster': return ok(rosterPage(input))
      case '/core/commands/generate-report-card-result': {
        const { studentId, id, periodId, generatedAt } = input
        const submitted = [...assessments.values()].find(row => row.periodId === periodId && row.marksStatus === 'submitted')
        if (typeof id !== 'string' || !submitted || !marks(submitted.id).some(row => row.studentId === studentId))
          throw new Error('Expected a submitted grade before issuing the report')
        // The fixture supplies a predetermined result. The server owns the grading calculation.
        const grading = { policyRevision: 2, scaleId: 'scale', scaleRevision: 1, maximum: 20, decimalPlaces: 2, roundingMode: 'nearest', value: 16, reportedValue: 16, mention: { id: 'pass', code: 'A', label: 'Excellent' } }
        const report = {
          id,
          gradeLevelId,
          academicYearId,
          classGroupId,
          studentId,
          periodId,
          generatedAt,
          reportConfigurationRevision: 3,
          gradingPolicyRevision: 2,
          version: 1,
          status: 'draft',
          assessmentResultCount: 1,
          sectionResults: [],
          overallAverage: 16,
          rank: 1,
          classSize: 1,
          grading,
          attendanceSummary: { presentCount: 1, absenceCount: 0, lateCount: 0, total: 1, attendanceRate: 1 },
        }
        if (!reports.has(id))
          reports.set(id, report)
        return ok(reports.get(id))
      }
      case '/core/commands/publish-report-card-result': {
        const result = reports.get(String(input.id))
        if (!result || result.studentId !== input.studentId || result.periodId !== input.periodId)
          throw new Error('Unexpected report publication')
        if (result.version !== input.reviewedDraftVersion || result.reportConfigurationRevision !== input.reviewedReportConfigurationRevision || result.gradingPolicyRevision !== input.reviewedGradingRevision)
          return conflict()
        Object.assign(result, { status: 'published', publishedAt: input.publishedAt, version: 2 })
        return ok(result)
      }
    }
  }
  return { handle, marks }
}
