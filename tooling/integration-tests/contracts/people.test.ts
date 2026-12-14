import { createContract, createScenario } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport, testClock } from '@edaya/web-testing'
import { expect, test } from 'bun:test'

const contract = createContract()
const origin = 'http://127.0.0.1:9999'
const schoolId = '00000000-0000-4000-8000-000000000003'
const classGroupId = '00000000-0000-4000-8000-000000000020'

test('generated people commands keep their IDs, order, payloads and declared response shapes', async () => {
  const clock = testClock()
  const id = clock.id()
  const guardianId = clock.id()
  const createdAt = new Date(clock.now()).toISOString()
  const student = { id, schoolId, firstName: 'Noa', lastName: 'Diop', status: 'active' }
  const guardian = { id: guardianId, schoolId, firstName: 'Mariam', lastName: 'Diop', email: 'mariam@edaya.test' }
  const enroll = { id: `enr-${id}`, studentId: id, classGroupId, createdAt }
  const link = { id: `gl-${guardianId}-${id}`, guardianId, studentId: id, relationship: 'mother', createdAt }
  const register = { id, requestId: id, schoolId, firstName: student.firstName, lastName: student.lastName }
  const parent = { ...guardian, requestId: guardianId, sendAccountInvitation: false }
  const responses = [student, { ...enroll, enrollmentIndex: 1, academicYearId: clock.id() }, guardian, { ...link, schoolId }]
  const transport = recordingTransport(responses)
  const client = createSchoolClient(transport)
  await client.commands.registerStudent(register)
  await client.commands.enrollStudent(enroll)
  await client.commands.registerGuardian(parent)
  await client.commands.linkGuardianToStudent(link)
  const names = ['register-student', 'enroll-student', 'register-guardian', 'link-guardian-to-student']
  expect(transport.requests.map(row => row.body)).toEqual([register, enroll, parent, link])
  for (const [index, { method, path, body }] of transport.requests.entries()) {
    expect(method).toBe('POST')
    expect(path).toBe(`/core/commands/${names[index]}`)
    contract(method, new URL(path, origin), body)(200, responses[index])
  }
})

test('generated directory and roster queries preserve filters, offset, URL escaping and abort signals', async () => {
  const controller = new AbortController()
  const pages = [{ rows: [], total: 0, limit: 25, offset: 0 }, { studentIds: [] }]
  const transport = recordingTransport(pages)
  const client = createSchoolClient(transport)
  const query = { q: 'Élève & +', classGroupId, status: 'active' }
  await client.queries.getStudentDirectory({ ...query, offset: 0, limit: 25, view: 'class-roster' }, { signal: controller.signal })
  await client.queries.getClassRosterMemberIds(query, { signal: controller.signal })
  expect(transport.requests).toHaveLength(2)
  for (const [i, request] of transport.requests.entries()) {
    const url = new URL(request.path, origin)
    expect(url.pathname).toBe(i ? '/core/directory/class-roster/member-ids' : '/core/directory/students')
    expect(Object.fromEntries(url.searchParams)).toEqual(i ? query : { ...query, offset: '0', limit: '25', view: 'class-roster' })
    expect(request.signal).toBe(controller.signal)
    expect(request.method).toBe('GET')
    contract(request.method, url, request.body)(200, pages[i])
  }
  controller.abort()
  await expect(client.queries.getStudentDirectory({}, { signal: controller.signal })).rejects.toThrow()
  expect(transport.requests).toHaveLength(2)
})

test('the optional workspace queries and entity reads return the same persisted family', () => {
  const state = createScenario('staff')
  const { challenge } = state.handle('/auth/edaya/otp/start', { value: 'invited-school-owner@edaya.test' }, new Headers()).body as { challenge: string }
  const login = state.handle('/auth/edaya/otp/verify', { challenge, code: '314159' }, new Headers())
  const { accessToken } = state.handle('/auth/edaya/access-token', {}, new Headers({ cookie: login.cookie! })).body as { accessToken: string }
  const headers = new Headers({ 'authorization': `Bearer ${accessToken}`, 'x-actor-kind': 'staff', 'x-school-id': schoolId })
  const post = (path: string, input: object) => {
    const check = contract('POST', new URL(path, origin), input)
    const result = state.handle(path, { ...input }, headers)
    check(result.status, result.body)
    return result.body
  }
  const clock = testClock()
  const studentId = clock.id()
  const guardianId = clock.id()
  const student = post('/core/commands/register-student', { id: studentId, requestId: studentId, schoolId, firstName: 'Noa', lastName: 'Diop' })
  const placement = post('/core/commands/enroll-student', { id: `enr-${studentId}`, studentId, classGroupId, createdAt: new Date(clock.now()).toISOString() })
  const guardian = post('/core/commands/register-guardian', { id: guardianId, requestId: guardianId, schoolId, firstName: 'Mariam', lastName: 'Diop', sendAccountInvitation: false })
  const link = post('/core/commands/link-guardian-to-student', { id: `gl-${guardianId}-${studentId}`, studentId, guardianId, relationship: 'mother' })
  expect(post('/core/entities/guardian-links/list', { studentId })).toEqual([link])
  expect(post('/core/queries/get-student-contacts', { studentId })).toEqual({ guardians: [guardian], links: [link] })
  expect(post('/core/queries/get-student-profile', { studentId })).toMatchObject({ profile: { student, classId: classGroupId, guardian: { firstName: 'Mariam' } } })
  expect(post('/core/queries/get-guardian-profile', { guardianId })).toEqual({ guardian, links: [link] })
  expect(post('/core/queries/get-student-placement-history', { studentId })).toMatchObject({ enrollments: [placement] })
  expect(post('/core/queries/get-student-notes-with-authors', { studentId, includeAuthors: true })).toEqual({ notes: [], authors: [] })
})

test('teacher registration, homeroom and timetable keep the generated command and query contracts', async () => {
  const id = testClock().id()
  const teacher = { id, schoolId, firstName: 'Nina', lastName: 'Sow', isActive: true }
  const academicYearId = '00000000-0000-4000-8000-000000000004'
  const assignment = { id: 'ta-1', academicYearId, teacherId: id, kind: 'homeroom', classGroupId, status: 'active' } as const
  const query = { teacherId: id, startDate: '2026-09-01', endDate: '2027-06-30' }
  const replies = [teacher, assignment, { ...query, events: [] }]
  const transport = recordingTransport(replies)
  const client = createSchoolClient(transport)
  const registration = { ...teacher, requestId: id }
  await client.commands.registerTeacher(registration)
  await client.commands.assignTeacher(assignment)
  await client.queries.getTeacherTimetable(query)
  expect(transport.requests.map(({ path }) => path)).toEqual(['/core/commands/register-teacher', '/core/commands/assign-teacher', '/core/queries/get-teacher-timetable'])
  expect(transport.requests.map(({ body }) => body)).toEqual([registration, assignment, query])
  for (const [i, { method, path, body }] of transport.requests.entries()) {
    expect(method).toBe('POST')
    contract(method, new URL(path, origin), body)(200, replies[i])
  }
})

test('staff invitation and profile preview preserve request IDs, scope and preview-only flags', async () => {
  const id = testClock().id()
  const member = { id, schoolId, firstName: 'Awa', lastName: 'Ba', email: 'colleague@edaya.test' }
  const registration = { ...member, requestId: id, sendAccountInvitation: true }
  const profile = { staffId: id, profileId: 'directory', academicYearId: 'year', customScopes: [], useDefaultScopes: false }
  const binding = { id: 'binding', schoolId, ...profile, warnings: [], sortOrder: 0, resolution: { changes: [], warnings: [] } }
  const responses = [member, binding, binding]
  const transport = recordingTransport(responses)
  const client = createSchoolClient(transport)
  await client.commands.registerStaffMember(registration)
  await client.commands.applyStaffPermissionProfile({ ...profile, previewOnly: true })
  await client.commands.applyStaffPermissionProfile(profile)
  expect(transport.requests.map(row => row.body)).toEqual([registration, { ...profile, previewOnly: true }, profile])
  for (const [i, { method, path, body }] of transport.requests.entries()) {
    expect(method).toBe('POST')
    expect(path).toBe(i ? '/core/commands/apply-staff-permission-profile' : '/core/commands/register-staff-member')
    contract(method, new URL(path, origin), body)(200, responses[i])
  }
})
