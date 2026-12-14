import { expect, test } from 'bun:test'
import { createContract, createScenario } from '../src'

function admit(state: ReturnType<typeof createScenario>, email = 'admin@edaya.test') {
  const { challenge } = state.handle('/auth/edaya/otp/start', { value: email }, new Headers()).body as { challenge: string }
  const login = state.handle('/auth/edaya/otp/verify', { challenge, code: '314159' }, new Headers())
  const cookie = new Headers({ cookie: login.cookie! })
  const { accessToken } = state.handle('/auth/edaya/access-token', {}, cookie).body as { accessToken: string }
  return { cookie, headers: new Headers({ 'authorization': `Bearer ${accessToken}`, 'x-actor-kind': 'platform' }) }
}

test('isolates sessions, invitations and reads and rejects unexpected operations', () => {
  const a = createScenario()
  const b = createScenario()
  const { cookie, headers } = admit(a)
  expect(b.handle('/auth/edaya/session', {}, cookie).status).toBe(401)
  expect(b.handle('/core/platform/me', {}, headers).status).toBe(401)
  expect(() => a.handle('/core/platform/unknown', {}, headers)).toThrow('Unhandled')
  const other = admit(b)
  a.handle('/core/platform/creation-invitations/issue', { email: 'sample@edaya.test' }, headers)
  expect(a.mailbox).toBeTruthy()
  expect(b.mailbox).toBe('')
  const path = '/core/platform/creation-invitations/list'
  expect(a.handle(path, { search: 'sample' }, headers).body).toMatchObject({ total: 1 })
  expect(a.handle(path, { offset: 1 }, headers).body).toMatchObject({ items: [] })
  expect(b.handle(path, {}, other.headers).body).toMatchObject({ total: 0 })
  a.handle('/auth/edaya/sign-out', {}, cookie)
  expect(a.handle(path, {}, headers).status).toBe(401)
  expect(b.handle(path, {}, other.headers).status).toBe(200)
})

test('rejects school context in platform calls and access by a school-only owner', () => {
  const state = createScenario()
  const { headers } = admit(state)
  headers.set('x-school-id', 'wrong')
  expect(() => state.handle('/core/platform/me', {}, headers)).toThrow('Invalid platform')
  const owner = admit(state, 'invited-school-owner@edaya.test')
  expect(state.handle('/core/platform/me', {}, owner.headers).status).toBe(403)
})

test('file grants preserve the upload and isolate each school and test scenario', () => {
  const state = createScenario('staff')
  const { headers } = admit(state, 'invited-school-owner@edaya.test')
  headers.set('x-actor-kind', 'staff')
  const origin = 'http://127.0.0.1:4391'
  const path = '/core/files/upload-intents'
  const input = { fileName: 'report #1.pdf', mimeType: 'application/pdf', sizeBytes: 3, ownerKind: 'student', ownerId: 'student' }
  const contract = createContract()
  const intent = state.handle(path, input, headers, 'POST', origin)
  contract('POST', new URL(path, origin), input)(intent.status, intent.body)
  const { uploadUrl, attachmentId } = intent.body as { uploadUrl: string, attachmentId: string }
  const put = new URL(uploadUrl)
  const bytes = Uint8Array.from([0, 255, 82]).buffer
  const upload = new Headers({ 'Content-Type': input.mimeType })
  expect(() => state.handle(put.pathname, { bytes: new ArrayBuffer(2) }, upload, 'PUT')).toThrow('intent')
  expect(state.handle(put.pathname, { bytes }, upload, 'PUT').status).toBe(204)
  expect(createScenario('staff').handle(put.pathname, { bytes }, upload, 'PUT').status).toBe(404)
  const grantPath = `/core/files/${attachmentId}/download-url`
  const grant = state.handle(grantPath, {}, headers, 'GET', origin)
  contract('GET', new URL(grantPath, origin), undefined)(grant.status, grant.body)
  const url = new URL((grant.body as { downloadUrl: string }).downloadUrl)
  expect(url.origin).toBe(origin)
  expect(url.searchParams.get('fileName')).toBe(input.fileName)
  expect(state.handle(url.pathname, {}, new Headers(), 'GET').status).toBe(401)
  const result = state.handle(url.pathname, {}, headers, 'GET')
  expect(result.mime).toBe(input.mimeType)
  expect(new Uint8Array(result.body as ArrayBuffer)).toEqual(new Uint8Array(bytes))
})

test('directory query contracts accept nullable integer offsets on the wire and reject malformed values', () => {
  const validate = createContract()
  const url = new URL('http://127.0.0.1/core/directory/students?offset=25&limit=10')
  validate('GET', url, undefined)(200, { offset: 25, limit: 10, rows: [], total: 0 })
  for (const value of ['', '1.5', 'no']) {
    url.searchParams.set('offset', value)
    expect(() => validate('GET', url, undefined)).toThrow('query offset')
  }
})

test('registration retries do not duplicate placements or expose another school’s students', () => {
  const state = createScenario('schools')
  const { headers } = admit(state, 'invited-school-owner@edaya.test')
  headers.set('x-actor-kind', 'staff')
  const schoolId = '00000000-0000-4000-8000-000000000003'
  const classGroupId = '00000000-0000-4000-8000-000000000020'
  const year = '00000000-0000-4000-8000-000000000004'
  headers.set('x-school-id', schoolId)
  const register = (id: string) => state.handle('/core/commands/register-student', { schoolId, id, firstName: id, lastName: 'Diop', requestId: id }, headers)
  const enroll = () => state.handle('/core/commands/enroll-student', { id: 'placement', studentId: 'Noa', classGroupId }, headers)
  const list = (input = {}) => state.handle('/core/directory/students', input, headers, 'GET').body
  register('Noa')
  headers.set('x-academic-year-id', 'previous')
  expect(enroll).toThrow('class')
  expect(list({ classGroupId })).toMatchObject({ total: 0 })
  headers.set('x-academic-year-id', year)
  enroll()
  register('Noa')
  enroll()
  register('Fatou')
  expect(list({ classGroupId })).toMatchObject({ total: 1, rows: [{ id: 'Noa', enrollmentId: 'placement' }] })
  expect(list({ q: 'fat' })).toMatchObject({ total: 1, rows: [{ id: 'Fatou' }] })
  expect(list({ limit: 1, offset: 1 })).toMatchObject({ total: 2, rows: [{ id: 'Fatou' }] })
  expect(state.handle('/core/queries/get-app-shell-counts', {}, headers).body).toMatchObject({ studentCount: 2, activeEnrollmentCountsByClass: { [classGroupId]: 1 } })
  headers.set('x-school-id', '00000000-0000-4000-8000-000000000103')
  expect(list()).toMatchObject({ total: 0 })
  expect(() => register('Noa')).toThrow('scope')
  headers.set('x-school-id', schoolId)
  expect(list()).toMatchObject({ total: 2 })
})

test('teacher assignments persist on retry and expose a timetable only in the selected school and year', () => {
  const state = createScenario('schools')
  const { headers } = admit(state, 'invited-school-owner@edaya.test')
  const schoolId = '00000000-0000-4000-8000-000000000003'
  const classGroupId = '00000000-0000-4000-8000-000000000020'
  const academicYearId = '00000000-0000-4000-8000-000000000004'
  headers.set('x-actor-kind', 'staff')
  headers.set('x-school-id', schoolId)
  headers.set('x-academic-year-id', academicYearId)
  const teacherId = 'ines'
  const register = () => state.handle('/core/commands/register-teacher', { requestId: 'first', id: teacherId, schoolId, firstName: 'Ines', lastName: 'Ba' }, headers)
  const assign = () => state.handle('/core/commands/assign-teacher', { id: 'assignment', teacherId, classGroupId, kind: 'homeroom', academicYearId }, headers)
  const directory = () => state.handle('/core/directory/teachers', { q: 'ines' }, headers, 'GET').body
  const timetable = () => state.handle('/core/queries/get-teacher-timetable', { teacherId, startDate: '2026-12-01', endDate: '2026-12-31' }, headers).body
  register()
  expect(timetable()).toMatchObject({ events: [] })
  assign()
  register()
  assign()
  expect(directory()).toMatchObject({ total: 1, assignmentCounts: { ines: 1 } })
  expect(timetable()).toMatchObject({ events: [{ classGroupId, title: 'Class meeting' }] })
  headers.set('x-academic-year-id', 'previous')
  expect(timetable()).toMatchObject({ events: [] })
  expect(assign).toThrow('class')
  headers.set('x-school-id', '00000000-0000-4000-8000-000000000103')
  expect(directory()).toMatchObject({ total: 0 })
  expect(register).toThrow('registration')
})

test('only committed profile assignments change the invited colleague’s effective grants', () => {
  const state = createScenario('staff')
  const { headers } = admit(state, 'invited-school-owner@edaya.test')
  const schoolId = '00000000-0000-4000-8000-000000000003'
  const academicYearId = '00000000-0000-4000-8000-000000000004'
  const email = 'colleague@edaya.test'
  headers.set('x-actor-kind', 'staff')
  headers.set('x-school-id', schoolId)
  headers.set('x-academic-year-id', academicYearId)
  const input = { schoolId, id: 'staff', requestId: 'staff', firstName: 'Awa', lastName: 'Ba', email, sendAccountInvitation: true }
  const path = '/core/commands/register-staff-member'
  state.handle(path, input, headers)
  state.handle(path, input, headers)
  expect(state.handle('/core/directory/staff', { q: 'awa' }, headers, 'GET').body).toMatchObject({ total: 1 })
  const colleague = admit(state, email).headers
  colleague.set('x-actor-kind', 'staff')
  const target = '/core/commands/apply-staff-permission-profile'
  const profile = { profileId: 'directory', staffId: input.id, academicYearId, useDefaultScopes: false }
  const grants = () => state.handle('/core/authorization/effective-grants', {}, colleague).body
  state.handle(target, { ...profile, previewOnly: true }, headers)
  expect(grants()).toMatchObject({ actorId: input.id, grants: [] })
  state.handle(target, profile, headers)
  state.handle(target, profile, headers)
  expect(grants()).toMatchObject({ actorId: input.id, grants: [{ permission: 'STAFF_READ', source: 'assignment' }] })
  expect(state.handle(target, profile, colleague).status).toBe(403)
  colleague.set('x-academic-year-id', 'other')
  expect(grants()).toMatchObject({ grants: [] })
  colleague.set('x-actor-id', 'other')
  expect(state.handle('/core/authorization/effective-grants', {}, colleague).status).toBe(403)
})
