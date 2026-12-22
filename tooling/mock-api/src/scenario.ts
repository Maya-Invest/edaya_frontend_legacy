import { Buffer } from 'node:buffer'
import { corrections } from './corrections'
import { fileStore } from './files'
import dataset from './fixtures/dataset.json'
import fixture from './fixtures/school.json'
import { operations } from './operations'
import { createPeople } from './people'
import { directoryHandlers } from './platform'
import { staffDirectory } from './staff'
import { teacherHandlers } from './teachers'

type Role = 'admin' | 'owner' | 'reader' | 'successor' | 'colleague' | 'teacher'
type Input = Record<string, unknown>
export interface Reply { status: number, body: unknown, cookie?: string, mime?: string }
const ok = (body: unknown, cookie?: string): Reply => ({ status: 200, body, cookie })
const fail = (status: number, code: string): Reply => ({ status, body: { code, message: code } })
const now = Date.UTC(2026, 11, 13, 12)
const expires = Date.UTC(2026, 11, 20, 12)
function snapshot(role: Role, email: string) {
  const id = `subject-${role}`
  const createdAt = new Date(now).toISOString()
  const identifier = { id: `email-${role}`, kind: 'email', value: email, verifiedAt: now, messagingPrimary: true, recoveryEligible: true }
  return {
    account: { id, name: '', status: 'active', securityVersion: 0, identifiers: [identifier], createdAt: now },
    user: { id, accountId: id, name: '', email, emailVerified: true, phone: null, phoneVerified: false, createdAt },
    session: { id: `session-${role}`, accountId: id, userId: id, createdAt, expiresAt: new Date(expires).toISOString(), secondFactorAt: null },
  }
}

function list<T>(items: T[], input: Input) {
  const offset = Number(input.offset ?? 0)
  const search = String(input.search ?? '').toLowerCase()
  const matching = items.filter(item => JSON.stringify(item).toLowerCase().includes(search))
  return { offset, items: matching.slice(offset, offset + Number(input.limit ?? 25)), total: matching.length }
}

export function createScenario(seed: 'empty' | 'staff' | 'settings' | 'mfa' | 'invited' | 'schools' | 'email-only' | 'discovery-error' | 'offline' | 'claims' = 'empty') {
  const handlers = directoryHandlers(list)
  const data = structuredClone(fixture)
  if (seed === 'settings')
    data.settings.accountInvitationsEnabled = false
  const other = seed === 'schools'
    ? JSON.parse(JSON.stringify(fixture)
      .replaceAll('00000000-0000-4000-8000-0000000000', '00000000-0000-4000-8000-0000000001')
      .replaceAll('Invited browser school', 'Second browser school')
      .replaceAll('2026-2027', '2025-2026')) as typeof fixture
    : undefined
  let staff = staffDirectory(data)
  const secondaryStaff = other && staffDirectory(other)
  const directories = new Map<string, { people: ReturnType<typeof createPeople>, teachers: ReturnType<typeof teacherHandlers> }>()
  const files = fileStore()
  const ops = operations(data, list)
  let enrolled = false
  let proof = ''
  let recovery = ''
  const issues: string[] = []
  const calls: string[] = []
  const tokens = new Map<string, Role>()
  const languages = new Map<Role, string | null>()
  const sessions = new Map<string, Role>()
  const challenges = new Map<string, Role>()
  const invitations: (typeof fixture.invitation)[] = []
  let sequence = 0
  let ready = seed === 'staff' || seed === 'schools'
  let admitted = false
  let mailbox = seed === 'invited' ? 'test-school-invitation' : ''
  let transfer: Record<string, unknown> | undefined
  let owner: Role = 'owner'
  const faults = new Map<string, { delay?: number, status?: number }>()
  const teacherEmail = 'teacher-portal@edaya.test'
  const account = (role: Role) => snapshot(role, role === 'teacher' ? teacherEmail : role === 'colleague' ? String(staff.invited()?.email) : role === 'admin' ? data.operator.email : role === 'reader' ? ops.reader()!.email : role === 'successor' ? String(transfer?.email) : data.invitation.email)
  function login(role: Role, body: object) {
    const sid = `session-${++sequence}`
    sessions.set(sid, role)
    return ok(body, `edaya-local=${sid}; HttpOnly; Path=/; SameSite=Lax`)
  }
  function handle(path: string, input: Input, headers: Headers, method = 'POST', origin = 'http://127.0.0.1'): Reply {
    const sid = /(?:^|; )edaya-local=([^;]+)/.exec(headers.get('cookie') ?? '')?.[1] ?? ''
    const role = sessions.get(sid)
    const challenge = String(input.challenge ?? '')
    switch (path) {
      case '/reference':
        if (method !== 'GET' || (seed !== 'discovery-error' && seed !== 'offline'))
          throw new Error('Unexpected API health check')
        return seed === 'offline' ? fail(503, 'unavailable') : ok({})
      case '/auth/edaya/testing/capabilities': return ok({ otpAccess: true })
      case '/auth/edaya/methods':
        if (seed === 'discovery-error' || seed === 'offline')
          return fail(503, 'unavailable')
        if (seed === 'email-only')
          return ok({ ...data.methods, methods: data.methods.methods.map(method => method.kind === 'phone' ? { ...method, available: false } : method) })
        return ok(data.methods)
      case '/auth/edaya/terms': return ok({ enforced: false, document: null })
      case '/auth/edaya/notification-language/select':
      case '/auth/edaya/notification-language':
        if (!role)
          return fail(401, 'unauthorized')
        if (path.endsWith('/select'))
          languages.set(role, typeof input.locale === 'string' ? input.locale : null)
        return ok({ locale: languages.get(role) ?? null })
      case '/auth/edaya/security': return ok({ totpEnabled: false, totpRequired: false })
      case '/auth/edaya/session': return role ? ok(account(role)) : fail(401, 'unauthorized')
      case '/auth/edaya/otp/start': {
        const contact = input.value
        if (contact === '+2250712345678' || contact === 'fixture@example.com')
          return { status: 400, body: { code: 'fixture_rejection', message: 'Fixture rejected' } }
        if (!contact || ((seed !== 'staff' || contact !== teacherEmail) && contact !== data.operator.email && contact !== ops.reader()?.email && contact !== data.invitation.email && contact !== staff.invited()?.email))
          return fail(400, 'unknown_identifier')
        const key = `challenge-${++sequence}`
        challenges.set(key, contact === teacherEmail ? 'teacher' : contact === staff.invited()?.email ? 'colleague' : contact === data.operator.email ? 'admin' : contact === ops.reader()?.email ? 'reader' : 'owner')
        return ok({ state: 'primary_required', lifecycle: 'pending', challenge: key, channel: 'email', delivery: 'sent', expiresAt: now + 300000, nextResendAt: now + 60000, serverNow: now, actions: { resend: false, sms: false } })
      }
      case '/auth/edaya/testing/otp': return challenges.has(challenge) ? ok({ challenge, otp: '314159', expiresAt: now + 300000 }) : fail(400, 'expired')
      case '/auth/edaya/otp/verify': {
        const actor = challenges.get(challenge)
        if (!actor || input.code !== '314159')
          return fail(400, 'invalid_code')
        challenges.delete(challenge)
        if (seed === 'mfa' && actor === 'admin') {
          proof = `factor-${++sequence}`
          return ok({ state: enrolled ? 'totp_required' : 'enrollment_required', challenge: proof })
        }
        if (actor === 'colleague')
          Object.assign(staff.invited()!, { subjectId: 'subject-colleague', onboardingWizardCompletedAt: data.staff.onboardingWizardCompletedAt })
        return login(actor, { ...account(actor), state: 'complete' })
      }
      case '/auth/edaya/recovery':
      case '/auth/edaya/totp/enroll': {
        if (!proof || challenge !== proof || (path.endsWith('recovery') && (!recovery || input.code !== recovery)))
          return fail(400, 'invalid_code')
        recovery = ''
        proof = `confirmation-${++sequence}`
        return ok({ state: 'enrollment_required', challenge: proof, secret: 'TESTONLYTESTONLY' })
      }
      case '/auth/edaya/totp/confirm': {
        if (!proof.startsWith('confirmation-') || proof !== challenge || input.code !== '271828')
          return fail(400, 'invalid_code')
        proof = ''
        enrolled = true
        recovery = `RECOVERY${++sequence}`
        return login('admin', { ...account('admin'), state: 'complete', recoveryCodes: [recovery] })
      }
      case '/auth/edaya/access-token': {
        if (!role)
          return fail(401, 'unauthorized')
        const claims = { sub: account(role).user.id, sid: account(role).session.id }
        const token = `fixture.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${++sequence}`
        tokens.set(token, role)
        return ok({ accessToken: token, tokenType: 'Bearer', expiresAt: new Date(expires).toISOString() })
      }
      case '/auth/edaya/sign-out': {
        sessions.delete(sid)
        for (const [key, actor] of tokens) {
          if (actor === role)
            tokens.delete(key)
        }
        return ok({ success: true }, 'edaya-local=; Max-Age=0; Path=/')
      }
      case '/public/invitation-claims/verify':
        if (seed === 'claims') {
          switch (String(input.token).replace(/^fixture-claim-/, '')) {
            case 'teacher':
            case 'guardian':
              return ok({ ...data.review, kind: String(input.token).slice('fixture-claim-'.length) })
            case 'existing': return ok({ ...data.review, kind: 'staff', action: 'sign_in' })
            case 'wrong': return ok({ ...data.review, kind: 'staff', action: 'switch_account' })
            case 'expired':
            case 'revoked':
            case 'already_accepted':
            case 'invalid': return fail(400, `invitation_${input.token}`)
            default: throw new Error('Unknown claim fixture')
          }
        }
        if (!mailbox || input.token !== mailbox || data.invitation.status !== 'pending')
          return fail(400, 'invitation_invalid')
        if (role === 'owner' && !transfer)
          return ok({ ...data.review, action: 'accept' })
        return ok(transfer ? { ...data.review, kind: 'school-ownership', schoolName: data.schools[1]!.name } : data.review)
      case '/public/invitation-claims/complete':
        if (!mailbox || input.claim !== data.review.claim || data.invitation.status !== 'pending')
          return fail(400, 'invitation_invalid')
        if (transfer) {
          owner = 'successor'
          mailbox = ''
          Object.assign(transfer, { status: 'consumed', consumedBy: 'subject-successor' })
          data.staff.subjectId = 'subject-successor'
          return login(owner, { state: 'accepted', kind: 'school-ownership', schoolId: data.provision.schoolId })
        }
        admitted = true
        mailbox = ''
        return login('owner', { state: 'accepted', kind: 'school-creation', creationInvitationId: data.invitation.id })
    }
    const memory = path.match(/^\/core\/files\/memory\/([^/]+)$/)
    if (memory && method === 'PUT' && input.bytes instanceof ArrayBuffer)
      return files.upload(decodeURIComponent(memory[1]!), input.bytes, headers.get('content-type'))
    const actor = tokens.get((headers.get('authorization') ?? '').replace(/^Bearer /, ''))
    if (!actor)
      return fail(401, 'unauthorized')
    if (path.startsWith('/core/platform') || (path === '/core/authorization/permission-catalog' && headers.get('x-actor-kind') === 'platform')) {
      if (actor !== 'admin' && actor !== 'reader')
        return fail(403, 'forbidden')
      if (headers.get('x-actor-kind') !== 'platform' || ['x-school-id', 'x-academic-year-id', 'x-actor-id', 'cookie'].some(name => headers.has(name)))
        throw new Error('Invalid platform context')
      if (actor === 'reader') {
        const reader = ops.reader()
        if (!reader?.isActive)
          return fail(403, 'inactive')
        if (path === '/core/platform/me')
          return ok({ ...data.operator, actorId: reader.id, email: reader.email, permissions: reader.permissions, subjectId: reader.subjectId })
        if (path !== '/core/platform/notification-deliveries/list' && path !== '/core/platform/notification-deliveries/inspect')
          return fail(403, 'forbidden')
      }
      switch (path) {
        case '/core/platform/me': return ok(data.operator)
        case '/core/platform/metrics/get': return ok(data.metrics)
        case '/core/platform/metrics/deliveries': return ok(data.deliveries)
        case '/core/platform/metrics/attention': return ok(data.attention)
        case '/core/platform/settings/get': return ok(data.settings)
        case '/core/platform/settings/update':
          if (input.revision !== data.settings.revision)
            return fail(409, 'ADMIN_REVISION_CONFLICT')
          Object.assign(data.settings, input.settings)
          data.settings.revision++
          return ok(data.settings)
        case '/core/platform/creation-invitations/list': return ok(list(invitations, input))
        case '/core/platform/creation-invitations/issue':
          if (!data.settings.accountInvitationsEnabled || !data.settings.creationInvitationsEnabled)
            return fail(409, 'invitation_disabled')
          if (invitations.length)
            return fail(409, 'invitation_exists')
          data.invitation.email = String(input.email)
          data.invitation.locale = String(input.locale ?? 'fr')
          mailbox = `test-school-invitation-${++sequence}`
          invitations.push(data.invitation)
          return ok(data.invitation)
        case '/core/platform/creation-invitations/act':
          if (input.id !== data.invitation.id || input.revision !== data.invitation.revision)
            return fail(409, 'ADMIN_REVISION_CONFLICT')
          if (input.action === 'revoke') {
            data.invitation.status = 'revoked'
            mailbox = ''
          }
          data.invitation.revision++
          return ok(data.invitation)
      }
      const response = ops.handle(path, input, method) ?? handlers(path, input, ready ? data.schools : data.schools.slice(0, 1))
      if (response)
        return response
      throw new Error(`Unhandled platform operation ${path}`)
    }
    if (actor === 'teacher') {
      const actorId = '00000000-0000-4000-8000-000000000076'
      const schoolId = data.provision.schoolId
      if (path === '/core/authorization/profiles')
        return ok({ profiles: [{ ...data.profiles.profiles[0], kind: 'teacher', actorId }] })
      if (path === '/core/authorization/effective-grants')
        return ok({ kind: 'teacher', actorId, schoolId, assuranceLevel: 'verified', grants: [] })
      return fail(403, 'forbidden')
    }
    if (actor === 'colleague') {
      const second = other && secondaryStaff && secondaryStaff.invited()?.email === staff.invited()?.email
        ? { scope: other, roster: secondaryStaff }
        : undefined
      const { scope, roster } = second && headers.get('x-school-id') === second.scope.provision.schoolId
        ? second
        : { scope: data, roster: staff }
      const actorId = roster.invited()?.id
      const schoolId = scope.provision.schoolId
      if (!actorId || (headers.has('x-actor-id') && headers.get('x-actor-id') !== actorId)
        || (headers.has('x-school-id') && headers.get('x-school-id') !== schoolId)) {
        return fail(403, 'forbidden')
      }
      if (path === '/core/authorization/profiles') {
        return ok({ profiles: [
          { ...data.profiles.profiles[0], actorId: staff.invited()?.id },
          ...(second ? [{ ...second.scope.profiles.profiles[0], actorId: second.roster.invited()?.id }] : []),
        ] })
      }
      if (path === '/core/authorization/effective-grants') {
        const year = headers.get('x-academic-year-id') ?? scope.academic.years[0]!.id
        return ok({ kind: 'staff', actorId, schoolId, assuranceLevel: 'verified', grants: roster.permissions(year) })
      }
      if (path.startsWith('/core/commands/') || path.startsWith('/core/school-administration/'))
        return fail(403, 'forbidden')
    }
    else if (actor !== 'owner' && actor !== 'successor') {
      return fail(403, 'forbidden')
    }
    if (path === '/core/onboarding/datasets')
      return ok(data.choices)
    if (path === `/core/onboarding/datasets/${dataset.id}/${dataset.version}`)
      return ok(dataset)
    if (path === '/core/onboarding/provision') {
      if (!admitted || input.creationInvitationId !== data.invitation.id)
        return fail(403, 'invitation_invalid')
      const details = input.school as { name: string, city: string }
      const previous = data.provision.schoolId
      const id = String(input.schoolId)
      const materialized = JSON.parse(JSON.stringify(data).replaceAll(previous, id)) as typeof data
      Object.assign(data, materialized)
      staff = staffDirectory(data)
      Object.assign(data.academic.school, { name: details.name, shortName: details.name, city: details.city })
      Object.assign(data.schools[1]!, { id, name: details.name, shortName: details.name, city: details.city })
      Object.assign(data.profiles.profiles[0]!, { schoolName: details.name, schoolShortName: details.name })
      data.invitation.status = 'consumed'
      invitations[0] = data.invitation
      ready = true
      return ok(data.provision)
    }
    if (path === '/core/authorization/profiles')
      return ok(ready ? { profiles: [...data.profiles.profiles, ...(other?.profiles.profiles ?? [])] } : { profiles: [] })
    if (!ready)
      return fail(403, 'no_school')
    const scope = other && headers.get('x-school-id') === other.provision.schoolId ? other : data
    if (actor !== 'colleague' && headers.has('x-actor-id') && headers.get('x-actor-id') !== scope.staff.id)
      throw new Error('Wrong actor scope')
    if (headers.has('x-school-id') && headers.get('x-school-id') !== scope.provision.schoolId)
      throw new Error('Wrong school scope')
    const school = scope.schools[1]!
    if (path === '/core/files/upload-intents')
      return files.intent(school.id, origin, input)
    if (memory && method === 'GET')
      return files.read(school.id, decodeURIComponent(memory[1]!))
    const download = path.match(/^\/core\/files\/([^/]+)\/download-url$/)
    if (download)
      return files.grant(school.id, origin, decodeURIComponent(download[1]!))
    if (path.startsWith('/core/school-administration/support/')) {
      const support = ops.handle(path, input, method)
      if (support)
        return support
    }
    if (!school.policy.active && path === '/core/authorization/effective-grants')
      return fail(403, 'school_suspended')
    switch (path) {
      case '/core/school-administration/support/context':
        return ok({ schoolId: school.id, isOwner: actor === owner, active: school.policy.active })
      case '/core/school-administration/preferences/update':
      case '/core/school-administration/preferences/get': {
        if (path.endsWith('/update')) {
          if (school.revision !== input.revision)
            return fail(409, 'ADMIN_REVISION_CONFLICT')
          Object.assign(school.policy, input.preferences)
          school.revision++
        }
        const { automaticInvitations, teacherCodes, notifications } = school.policy
        return ok({
          revision: school.revision,
          preferences: { automaticInvitations, teacherCodes, notifications },
          effective: { ...school.effective, revision: school.revision, systemRevision: data.settings.revision, accountInvitationsEnabled: data.settings.accountInvitationsEnabled, automaticInvitations: data.settings.accountInvitationsEnabled && (automaticInvitations ?? data.settings.automaticInvitationsDefault) },
        })
      }
      case '/core/school-administration/ownership/list': return ok({ items: transfer ? [transfer] : [] })
      case '/core/school-administration/ownership/start':
        transfer = { ...data.invitation, email: input.email, locale: input.locale, retainOutgoingStaff: input.retainOutgoingStaff, schoolId: school.id, outgoingOwner: 'subject-owner' }
        mailbox = `test-ownership-transfer-${++sequence}`
        return ok(transfer)
      case '/core/queries/list-teacher-corrections':
      case '/core/queries/get-teacher-correction':
        return ok(corrections(school.id, input))
      case '/core/entities/academic-years/list': return ok(scope.academic.years)
      case '/core/entities/academic-periods/list': return ok(scope.academic.periods)
      case `/core/entities/schools/${scope.provision.schoolId}`: return ok(scope.academic.school)
      case '/core/authorization/effective-grants':
        return ok({ kind: 'staff', actorId: scope.staff.id, schoolId: scope.staff.schoolId, assuranceLevel: 'verified', grants: scope.permissions.map(permission => ({ permission, scopes: [{ kind: 'school' }], source: actor === owner ? 'owner' : 'manual' })) })
      case `/core/entities/staff-members/${scope.staff.id}`: return ok(scope.staff)
      case '/core/onboarding/account-status': return ok(scope.provision.status)
      case '/core/queries/get-academic-context': return ok(scope.academic)
      case '/core/queries/get-report-configuration':
        return ok({ gradeLevelId: input.gradeLevelId, academicYearId: input.academicYearId, settings: { academicYearId: input.academicYearId }, modules: [], subjects: [] })
      case '/core/queries/get-school-messaging-methods': return ok({ business: [], invitation: [] })
      case '/core/queries/list-family-feedback-templates': return ok([])
      case '/core/queries/list-notification-deliveries': return ok({ items: [] })
      case '/core/queries/get-school-notification-configuration': {
        const events = ['announcementPublished', 'reportCardPublished', 'attendanceRecorded', 'assessmentResultRecorded', 'incidentRecorded', 'assessmentDueSoon', 'calendarEventReminder', 'studentPhotoApproved', 'studentPhotoRejected', 'familyFeedbackOpened', 'familyFeedbackReminder', 'familyFeedbackPublished', 'familyFeedbackPurgeReminder']
        return ok({ settings: {
          schoolId: school.id,
          defaultLocale: 'en',
          invitationSmsEnabled: false,
          accountInvitation: {},
          ...Object.fromEntries(events.map(event => [event, { enable_email: true, enable_push: false, enable_sms: false }])),
        } })
      }
      case '/core/entities/grade-levels/list': return ok(scope.levels)
      case '/core/entities/period-definitions/list': return ok([])
      case '/core/entities/class-groups/list': return ok(scope.classes)
      case '/core/queries/get-app-shell-counts': return ok(scope.counts)
      case '/core/inbox/unresolved-count': return ok({ count: 0 })
      case '/core/queries/get-school-overview': return ok(scope.overview)
      default: {
        const level = scope.levels.find(row => path === `/core/entities/grade-levels/${row.id}`)
        if (level)
          return ok(level)
        let directory = directories.get(school.id)
        if (!directory) {
          directory = { people: createPeople(scope, files), teachers: teacherHandlers(scope) }
          directories.set(school.id, directory)
        }
        const staffHandlers = scope === other ? secondaryStaff! : staff
        const reply = directory.people(path, input, headers, origin) ?? directory.teachers(path, input, headers) ?? staffHandlers.handle(path, input, headers)
        if (reply)
          return reply
        throw new Error(`Unhandled school operation ${path}`)
      }
    }
  }
  return { handle, issues, calls, faults, get mailbox() {
    return mailbox
  } }
}
export type Scenario = ReturnType<typeof createScenario>
