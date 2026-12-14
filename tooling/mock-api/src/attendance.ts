import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { entities } from './entities'

type Input = Record<string, unknown>
interface Entry { studentId: string, status: string }
interface Sheet extends Input {
  id: string
  date: string
  version: number
  status: string
  draftEntries: Entry[]
}
interface Mark extends Input, Entry {
  id: string
  sheetId: string
  workflowVersion: number
}
const ok = (body: unknown): Reply => ({ status: 200, body: structuredClone(body) })
const conflict = (): Reply => ({ status: 409, body: { code: 'conflict', message: 'conflict' } })

export function attendanceHandlers(scope: typeof fixture, roster: () => { id: unknown, firstName: unknown, lastName: unknown }[]) {
  const group = scope.classes[0]!
  const { schoolId, academicYearId, id: classGroupId } = group
  const sheets = new Map<string, Sheet>()
  const records: Mark[] = []
  const marks = (id: string) => records.filter(row => row.sheetId === id)
  return (path: string, input: Input, year: string | null): Reply | undefined => {
    const active = !year || year === academicYearId
    if (path === '/core/entities/attendance-records/list')
      return ok(entities(active ? records : [], input))
    if (path === '/core/entities/attendance-sheets/list')
      return ok(entities(active ? [...sheets.values()] : [], input))
    if (!active)
      return
    if (path.startsWith('/core/entities/attendance-sheets/')) {
      const sheet = sheets.get(decodeURIComponent(path.split('/').at(-1)!))
      return sheet && ok(sheet)
    }
    switch (path) {
      case '/core/queries/get-attendance-roster':
        if (input.classGroupId === classGroupId)
          return ok({ students: roster() })
        break
      case '/core/queries/get-class-attendance-overview':
        if (input.classGroupId === classGroupId)
          return ok({ studentCount: roster().length, days: [...sheets.values()].map(({ id, date, draftEntries }) => ({ id, date, recordedCount: draftEntries.length || marks(id).length })) })
        break
      case '/core/queries/get-attendance-sheet-detail': {
        const sheet = sheets.get(String(input.sheetId))
        if (sheet)
          return ok({ classGroupId, date: sheet.date, students: roster(), marks: sheet.status === 'draft' ? sheet.draftEntries : marks(sheet.id) })
        break
      }
      case '/core/queries/get-attendance-call':
      case '/core/commands/save-attendance-draft':
      case '/core/commands/submit-attendance': {
        const { kind, date, classGroupId: target } = input.occurrence as Input
        if (kind !== 'daily' || target !== classGroupId || typeof date !== 'string')
          throw new Error('Unexpected attendance occurrence')
        const id = `daily:${classGroupId}:${date}`
        const previous = sheets.get(id)
        const version = previous?.version ?? 0
        const submitted = previous?.status === 'submitted'
        if (path === '/core/queries/get-attendance-call')
          return ok({ key: id, version, submitted, entries: previous?.draftEntries ?? [], records: marks(id), students: roster() })
        if (submitted || version !== input.expectedVersion)
          return conflict()
        const entries = input.entries as Entry[]
        const rosterStudentIds = roster().map(row => row.id)
        if (entries.some(entry => !rosterStudentIds.includes(entry.studentId)))
          throw new Error('Unexpected student outside attendance roster')
        const draft = path.endsWith('/save-attendance-draft')
        const sheet = { id, schoolId, classGroupId, kind, date, version: version + 1, status: draft ? 'draft' : 'submitted', draftEntries: draft ? structuredClone(entries) : [], rosterStudentIds }
        sheets.set(id, sheet)
        if (!draft) {
          for (const { studentId, status } of entries)
            records.push({ id: `mark-${records.length + 1}`, schoolId, sheetId: id, studentId, status, justificationStatus: 'none', workflowVersion: 1 })
        }
        return ok(sheet)
      }
      case '/core/commands/correct-attendance-mark': {
        const record = records.find(row => row.id === input.recordId)
        if (!record || typeof input.status !== 'string')
          throw new Error('Unexpected attendance correction')
        if (record.workflowVersion !== input.expectedVersion)
          return conflict()
        record.status = input.status
        record.workflowVersion++
        return ok({ version: record.workflowVersion, record })
      }
    }
  }
}
