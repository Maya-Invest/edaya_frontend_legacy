import type { fileStore } from './files'
import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'
import { academicHandlers } from './academics'
import { attendanceHandlers } from './attendance'
import { communicationHandlers } from './communications'
import { documentHandlers } from './documents'
import { entities } from './entities'
import { feedbackHandlers } from './feedback'
import { financeHandlers } from './finance'
import { importHandlers } from './imports'
import { incidentHandlers } from './incidents'

type Input = Record<string, unknown>
const ok = (body: unknown): Reply => ({ status: 200, body })

export function createPeople(scope: typeof fixture, files: ReturnType<typeof fileStore>) {
  const students: Input[] = []
  const placements: Input[] = []
  const { id: classGroupId, academicYearId } = scope.classes[0]!
  function roster() {
    return students.filter(row => placements.some(link =>
      link.classGroupId === classGroupId && link.academicYearId === academicYearId && link.status === 'active' && link.studentId === row.id))
      .map(({ id, firstName, lastName }) => ({ id, firstName, lastName }))
  }
  const incidents = incidentHandlers(scope, students)
  const documents = documentHandlers(scope, files, placements)
  const attendance = attendanceHandlers(scope, roster)
  const messages = communicationHandlers(scope)
  const feedback = feedbackHandlers(scope)
  const finance = financeHandlers(scope, roster)
  const academics = academicHandlers(scope, roster)
  const guardians: Input[] = []
  const links: Input[] = []
  const invitations: Input[] = []
  const counts: Record<string, number> = scope.counts.activeEnrollmentCountsByClass
  const imports = importHandlers(scope, (student, placement) => {
    students.push(student)
    placements.push(placement)
    scope.counts.studentCount = students.length
    counts[classGroupId] = (counts[classGroupId] ?? 0) + 1
  })
  const schoolId = scope.provision.schoolId
  function invite(targetId: unknown, contactValue: unknown) {
    const invitation = {
      id: `invite-${invitations.length + 1}`,
      schoolId,
      kind: 'guardian',
      targetId,
      contactChannel: 'email',
      contactValue,
      status: 'pending',
      deliveryStatus: 'submitted',
      createdByStaffId: scope.staff.id,
      createdAt: '2026-12-13T12:00:00Z',
      expiresAt: '2026-12-20T12:00:00Z',
    }
    invitations.push(invitation)
    return invitation
  }
  function contacts(studentId: unknown) {
    const selected = links.filter(row => row.studentId === studentId)
    return { links: selected, guardians: guardians.filter(row => selected.some(link => link.guardianId === row.id)) }
  }
  function directory(input: Input, year: string | null) {
    const offset = Number(input.offset ?? 0)
    const limit = Number(input.limit ?? 50)
    const search = String(input.q ?? '').trim().toLowerCase()
    const rows = students.map((student) => {
      const placement = placements.find(item => item.studentId === student.id && (!year || item.academicYearId === year))
      const guardian = contacts(student.id).guardians[0]
      return {
        id: student.id,
        firstName: student.firstName,
        lastName: student.lastName,
        status: student.status,
        identifier: student.identifier ?? null,
        sourceFullName: student.sourceFullName ?? null,
        globalIdentifier: student.globalIdentifier ?? null,
        placeOfBirth: student.placeOfBirth ?? null,
        nationality: student.nationality ?? null,
        birthdate: student.birthDate ?? null,
        enrollmentDate: student.enrollmentDate ?? null,
        gender: student.gender ?? null,
        subjectId: null,
        classId: placement?.classGroupId ?? null,
        enrollmentId: placement?.id ?? null,
        guardianName: guardian ? [guardian.firstName, guardian.lastName].join(' ') : null,
        photoAttachmentId: null,
        photoUrl: null,
        pendingPhoto: false,
        average: null,
        attendance: null,
      }
    }).filter(row => (!input.classGroupId || row.classId === input.classGroupId) && (!input.status || row.status === input.status) && !input.photoReview
      && [row.firstName, row.lastName, row.identifier].join(' ').toLowerCase().includes(search))
    if (input.sort === 'name') {
      const direction = input.sortDir === 'desc' ? -1 : 1
      rows.sort((a, b) => direction * [a.lastName, a.firstName].join(' ').localeCompare([b.lastName, b.firstName].join(' '), 'fr'))
    }
    return { rows: rows.slice(offset, offset + limit), total: rows.length, offset, limit }
  }
  return (path: string, input: Input, headers: Headers, origin: string): Reply | undefined => {
    const year = headers.get('x-academic-year-id')
    const result = incidents(path, input) ?? imports(path, input, year) ?? academics(path, input, headers) ?? attendance(path, input, year) ?? messages(path, input) ?? feedback(path, input) ?? documents(path, input, origin) ?? (year === academicYearId || (!year && path === '/core/commands/get-auto-billing-options') ? finance(path, input) : undefined)
    if (result)
      return result
    if (path.startsWith('/core/entities/guardians/') && !path.endsWith('/list')) {
      const guardian = guardians.find(row => path === `/core/entities/guardians/${row.id}`)
      if (guardian)
        return ok(guardian)
    }
    switch (path) {
      case '/core/commands/register-guardian': {
        const { requestId, sendAccountInvitation, ...guardian } = input
        if (!requestId || !guardian.id || guardian.schoolId !== schoolId)
          throw new Error('Invalid guardian registration')
        const previous = guardians.find(row => row.id === guardian.id)
        if (previous)
          return ok(previous)
        guardians.push(guardian)
        scope.counts.guardianCount = guardians.length
        if (sendAccountInvitation && guardian.email)
          invite(guardian.id, guardian.email)
        return ok(guardian)
      }
      case '/core/commands/link-guardian-to-student': {
        if (!guardians.some(row => row.id === input.guardianId) || !students.some(row => row.id === input.studentId))
          throw new Error('Unknown guardian or student')
        const link = { ...input, schoolId }
        links.push(link)
        return ok(link)
      }
      case '/core/queries/get-invitation-phone-options': return ok({ email: true, methods: [] })
      case '/core/commands/send-account-invitation': {
        if (input.kind !== 'guardian' || !guardians.some(row => row.id === input.targetId && row.email === input.contactValue))
          throw new Error('Unknown guardian destination')
        return ok({ invitation: invite(input.targetId, input.contactValue) })
      }
      case '/core/entities/account-invitations/list': return ok(entities(invitations, input))
      case '/core/directory/guardians': {
        const offset = Number(input.offset ?? 0)
        const search = String(input.q ?? '').trim().toLowerCase()
        const matches = guardians.filter(row => [row.firstName, row.lastName, row.email].join(' ').toLowerCase().includes(search))
        const guardiansRaw = matches.slice(offset, offset + Number(input.limit ?? 50))
        const linksRaw = links.filter(link => guardiansRaw.some(row => row.id === link.guardianId))
        const studentsRaw = students.filter(student => linksRaw.some(row => row.studentId === student.id))
        const enrollmentsRaw = placements.filter(placement => studentsRaw.some(row => row.id === placement.studentId))
        return ok({ total: matches.length, guardiansRaw, linksRaw, studentsRaw, enrollmentsRaw })
      }
      case '/core/commands/register-student': {
        if (!input.id || input.schoolId !== schoolId)
          throw new Error('Wrong registration scope or missing student ID')
        const previous = students.find(row => row.id === input.id)
        if (previous)
          return ok(previous)
        const { requestId, ...student } = input
        if (!requestId)
          throw new Error('Missing student request ID')
        student.status = 'active'
        students.push(student)
        scope.counts.studentCount = students.length
        return ok(student)
      }
      case '/core/commands/enroll-student': {
        const group = scope.classes.find(row => row.id === input.classGroupId)
        if (!group || (year && group.academicYearId !== year) || !students.some(student => student.id === input.studentId))
          throw new Error('Unknown student or class in this school and year')
        const previous = placements.find(row => row.id === input.id)
        if (previous)
          return ok(previous)
        const row = { ...input, academicYearId: group.academicYearId, status: 'active', enrollmentIndex: 1, enrolledAt: input.enrolledAt ?? input.createdAt }
        placements.push(row)
        counts[group.id] = (counts[group.id] ?? 0) + 1
        return ok(row)
      }
      case '/core/directory/students': return ok(directory(input, year))
      case '/core/directory/class-roster/member-ids':
        return ok({ studentIds: directory({ ...input, limit: students.length }, year).rows.map(row => row.id) })
      case '/core/queries/get-student-profile': {
        const student = students.find(row => row.id === input.studentId)
        if (!student)
          return ok({ profile: null })
        const scope = input.classScope as Input | undefined
        const placement = placements.find(row => row.studentId === student.id && (!year || row.academicYearId === year)
          && (!scope || scope.classGroupId === row.classGroupId))
        const guardian = contacts(student.id).guardians[0]
        return ok({ profile: {
          student,
          classId: placement?.classGroupId ?? '',
          enrollmentId: placement?.id,
          average: 0,
          attendance: null,
          guardian: guardian ? { firstName: guardian.firstName, lastName: guardian.lastName } : null,
        } })
      }
      case '/core/queries/get-student-placement-history': {
        const enrollments = placements.filter(row => row.studentId === input.studentId)
        const classes = scope.classes.filter(row => enrollments.some(link => link.classGroupId === row.id)).map(({ id, name }) => ({ id, name }))
        return ok({ enrollments, classes })
      }
      case '/core/queries/get-student-contacts': return ok(contacts(input.studentId))
      case '/core/queries/get-student-notes-with-authors': return ok({ notes: [], authors: [] })
      case '/core/queries/get-guardian-profile':
        return ok({ guardian: guardians.find(row => row.id === input.guardianId) ?? null, links: links.filter(link => link.guardianId === input.guardianId) })
      case '/core/entities/students/list': return ok(entities(students, input))
      case '/core/entities/enrollments/list': return ok(entities(placements, input))
      case '/core/entities/guardians/list': return ok(entities(guardians, input))
      case '/core/entities/guardian-links/list': return ok(entities(links, input))
      case '/core/entities/student-photo-submissions/list':
      case '/core/entities/student-health-profiles/list':
      case '/core/entities/student-academic-year-profiles/list':
      case '/core/entities/placement-statuses/list':
      case '/core/entities/staff-assignments/list':
      case '/core/entities/student-notes/list':
        return ok([])
      case '/core/queries/get-student-subject-enrollments':
        return ok({ studentId: input.studentId, enrollments: [], placements: placements.filter(row => row.studentId === input.studentId), periods: [], offerings: [] })
    }
  }
}
