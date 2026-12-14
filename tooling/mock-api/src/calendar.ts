import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { entities } from './entities'

type Input = Record<string, unknown>
const ok = (body: unknown): Reply => ({ status: 200, body: structuredClone(body) })

export function calendarHandlers(scope: typeof fixture) {
  const schoolId = scope.provision.schoolId
  const scales = new Map<string, Input>()
  const periods = scope.academic.periods
  return (path: string, input: Input): Reply | undefined => {
    const period = periods.find(row => path === `/core/entities/academic-periods/${row.id}`)
    if (period)
      return ok(period)
    switch (path) {
      case '/core/entities/academic-periods/save': {
        const current = periods.find(row => row.id === input.id)
        if (!current || input.schoolId !== schoolId || current.academicYearId !== input.academicYearId || typeof input.name !== 'string'
          || current.isPublished !== input.isPublished || current.createdAt !== input.createdAt) {
          throw new Error('Unexpected calendar edit')
        }
        Object.assign(current, input)
        return ok(current)
      }
      case '/core/entities/grade-scales/list': return ok(entities([...scales.values()], input))
      case '/core/commands/configure-grade-scale': {
        const { id, requestId, action, expectedRevision, metadata } = input
        if (typeof id !== 'string' || !requestId)
          throw new Error('Missing grade scale or request ID')
        const current = scales.get(id)
        if (expectedRevision !== (current?.revision ?? 0))
          return { status: 409, body: { message: 'Grade scale revision conflict' } }
        if (action === 'delete' && current) {
          scales.delete(id)
          return ok(current)
        }
        if (action !== 'metadata' || !metadata || typeof metadata !== 'object')
          throw new Error('Unsupported grade scale operation')
        const saved = { ...metadata, schoolId, id, revision: Number(expectedRevision) + 1, intervalConvention: 'continuous', isDefault: false, ranges: [] }
        scales.set(id, saved)
        return ok(saved)
      }
    }
  }
}
