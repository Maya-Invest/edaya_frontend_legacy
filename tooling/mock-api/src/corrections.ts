export function corrections(schoolId: string, input: Record<string, unknown>) {
  const context = { className: '6ème 2', teacherName: 'Ada Teacher', students: [{ id: 'student', name: 'Robin Student' }] }
  const rows = ['first', 'second'].map((id, index) => {
    const targetId = `attendance-${id}`
    const base = { workflow: 'attendance', targetId, notes: null, teacherExplanation: null }
    return {
      id,
      schoolId,
      workflow: 'attendance',
      classGroupId: 'class',
      studentIds: ['student'],
      targetId,
      createdAt: `2026-10-2${7 + index}T12:00:00Z`,
      status: 'pending',
      version: 1,
      baseVersion: 0,
      authorSubjectId: 'teacher',
      reason: index ? 'Review afternoon roll call' : 'Review morning roll call',
      before: { ...base, status: 'absent' },
      proposal: { ...base, status: 'present' },
      consequences: ['review_discipline_outcomes'],
      revisions: [],
    }
  })
  if (input.correctionId) {
    const correction = rows.find(item => item.id === input.correctionId)
    if (!correction)
      throw new Error('Unexpected correction detail')
    return { correction, context, original: {}, history: [], allowedActions: { approve: true, reject: true, withdraw: true, publish: false } }
  }
  const offset = Number(input.offset)
  const limit = Number(input.limit)
  const matches = rows.filter(row => row.status === input.status && (!input.workflow || input.workflow === row.workflow)
    && (!input.search || row.reason.toLowerCase().includes(String(input.search).toLowerCase())))
  return { items: matches.slice(offset, offset + limit).map(row => ({ ...row, ...context, title: 'Attendance correction' })), filters: { classes: [], teachers: [], students: [] }, total: matches.length, offset, limit }
}
