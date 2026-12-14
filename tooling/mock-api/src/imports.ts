import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'

type Input = Record<string, unknown>
const ok = (body: unknown): Reply => ({ status: 200, body: structuredClone(body) })
const createdAt = '2026-12-13T12:00:00.000Z'

// One reviewed student file per scenario. Validation and matching are backend outcomes.
export function importHandlers(scope: typeof fixture, commit: (student: Input, placement: Input) => void) {
  const { schoolId, academicYearId, id: classGroupId, name } = scope.classes[0]!
  const { id: staffMemberId, subjectId } = scope.staff
  const batchId = 'import-001'
  const student = { id: 'student-import-001', schoolId, firstName: 'Aya', lastName: 'Touré', identifier: 'IMP-001', status: 'active' }
  const placement = { id: 'enrollment-import-001', studentId: student.id, academicYearId, classGroupId, status: 'active', enrollmentIndex: 1, enrolledAt: '2026-09-01T00:00:00.000Z' }
  const raw = { first_name: student.firstName, last_name: student.lastName, identifier: student.identifier, class_name: name, enrollment_effective_date: '2026-09-01' }
  const headers = Object.keys(raw)
  const csv = [headers.join(','), Object.values(raw).join(','), ''].join('\n')
  const sha256 = createHash('sha256').update(csv).digest('hex')
  const file = { id: 'revision-1', fileId: 'file-1', batchId, schoolId, type: 'students', templateVersion: 2, revision: 1, fileName: 'students.csv', storageKey: 'import/1', sha256, headers, createdAt }
  const digest = createHash('sha256').update(batchId + sha256).digest('hex')
  let state: 'draft' | 'validated' | 'running' | 'completed' | undefined
  let uploaded = false

  function batch() {
    const approved = state === 'running' || state === 'completed'
    return {
      id: batchId,
      schoolId,
      academicYearId,
      createdByStaffId: staffMemberId,
      createdBySubjectId: subjectId,
      createdAt,
      updatedAt: createdAt,
      revision: uploaded ? 2 : 1,
      defaultOnExisting: 'M',
      enrollmentEffectiveDate: null,
      state,
      previewDigest: state === 'draft' ? null : digest,
      workId: approved ? 'work-1' : null,
      approval: approved ? { staffMemberId, subjectId, assuranceLevel: 'standard', authenticatedAt: createdAt, approvedAt: createdAt, revision: 2, previewDigest: digest } : null,
    }
  }
  function detail() {
    const completed = state === 'completed'
    const outcome = completed ? 'created' : 'pending'
    const row = {
      id: 'row-1',
      schoolId,
      batchId,
      type: file.type,
      source: { fileId: file.fileId, revisionId: file.id, row: 2 },
      raw,
      values: raw,
      targetId: student.id,
      sourceKey: student.identifier,
      effectiveMode: 'M',
      inputDigest: sha256,
      operationId: 'op-1',
      dependencies: [],
      current: null,
      proposed: student,
      expectedDigest: null,
      issues: [],
      outcome,
      result: completed ? student : null,
    }
    return { batch: batch(), files: uploaded ? [file] : [], rows: state === 'draft' ? [] : [row], counts: state === 'draft' ? {} : { [outcome]: 1 } }
  }
  return (path: string, input: Input, year: string | null): Reply | undefined => {
    if (!path.startsWith('/core/imports/') || year !== academicYearId)
      return
    if (path === '/core/imports/history' && input.limit === 100)
      return ok({ batches: state && !input.before ? [batch()] : [] })
    if (path === '/core/imports/create' && !state && input.academicYearId === academicYearId
      && input.defaultOnExisting === 'M' && input.enrollmentEffectiveDate === null) {
      state = 'draft'
      return ok(batch())
    }
    if (path === '/core/imports/template' && input.type === 'students' && input.format === 'csv')
      return ok({ base64: Buffer.from(`${headers.join(',')}\n`).toString('base64'), fileName: 'students-v2.csv', contentType: 'text/csv' })
    if (path === '/core/imports/report' && state === 'completed' && input.batchId === batchId && input.fileId === file.fileId && input.format === 'csv')
      return ok({ base64: Buffer.from('identifier,outcome\nIMP-001,created\n').toString('base64'), fileName: 'corrections-students.csv', contentType: 'text/csv' })
    if (!state || input.batchId !== batchId)
      throw new Error('Unexpected import batch')
    switch (path) {
      case '/core/imports/detail': return ok(detail())
      case '/core/imports/submit':
        if (state !== 'draft' || uploaded || input.fileId || input.fileName !== file.fileName || input.type !== file.type || input.base64 !== Buffer.from(csv).toString('base64'))
          throw new Error('Unexpected student import upload')
        uploaded = true
        return ok(file)
      case '/core/imports/validate':
        if (!uploaded || state !== 'draft')
          throw new Error('No draft file to validate')
        state = 'validated'
        return ok(detail())
      case '/core/imports/confirm':
        if (state !== 'validated' || input.revision !== 2 || input.previewDigest !== digest)
          throw new Error('Expected the reviewed import revision and digest')
        state = 'running'
        return ok(batch())
      case '/core/imports/status':
        if (state === 'running') {
          state = 'completed'
          commit(student, placement)
        }
        if (state !== 'completed')
          throw new Error('Import has not started')
        return ok({ batch: batch(), counts: detail().counts, version: 3, updatedAt: createdAt })
    }
  }
}
