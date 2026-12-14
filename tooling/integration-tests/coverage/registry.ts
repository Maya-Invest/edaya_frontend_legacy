import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { BROWSER_SUITE_DIRECTORIES } from '../../repo/ops/browser-suites'
import journeys from './journeys.json'

const catalog = resolve(import.meta.dir, '../../../apps/webapp/tests/integration')
const projects = { W: 'webapp', A: 'webadmin', X: 'cross-app' } as const

export function validateJourneys(rows: typeof journeys) {
  const registered = new Set<string>()
  for (const row of rows) {
    const project = projects[row.id[0] as keyof typeof projects]
    if (!/^[AWX][0-9]{2}$/.test(row.id) || !row.behavior.trim() || project !== row.suite || registered.has(row.id))
      throw new Error('Invalid journey registration ' + row.id)
    registered.add(row.id)
  }
  for (const [prefix, count] of [['W', 20], ['A', 10], ['X', 5]] as const) {
    for (let ordinal = 1; ordinal <= count; ordinal++) {
      const id = prefix + String(ordinal).padStart(2, '0')
      if (!registered.has(id))
        throw new Error('Missing required journey ' + id)
    }
  }
  return registered
}

const candidates: Record<string, { journey: string, checkpoints: string[] }> = {
  'web.scenario.0001': { journey: 'W01', checkpoints: ['session-ended'] },
  'web.scenario.0002': { journey: 'W02', checkpoints: ['onboarding-resumed'] },
  'web.invitation.teacher.link': { journey: 'W01', checkpoints: ['invite-landing'] },
  'unauthenticated-redirect': { journey: 'W01', checkpoints: ['session-ended'] },
  'web.scenario.0003': { journey: 'W07', checkpoints: ['restricted-navigation', 'restricted-directory'] },
  'web.scenario.0014': { journey: 'W13', checkpoints: ['inbox-list'] },
  'web.scenario.0015': { journey: 'W13', checkpoints: ['inbox-opened'] },
  'web.scenario.0016': { journey: 'W13', checkpoints: ['inbox-read'] },
  'web.scenario.0017': { journey: 'W13', checkpoints: ['inbox-opened', 'notice-content'] },
  'web.scenario.0020': { journey: 'W04', checkpoints: ['directory-list'] },
  'web.scenario.0021': { journey: 'W04', checkpoints: ['student-reopened'] },
  'web.scenario.0026': { journey: 'W04', checkpoints: ['student-create-dialog', 'student-registered', 'student-profile'] },
  'web.scenario.0028': { journey: 'W04', checkpoints: ['student-profile'] },
  'web.scenario.0040': { journey: 'W15', checkpoints: ['certificate-history'] },
  'web.scenario.0041': { journey: 'W15', checkpoints: ['certificate-history', 'certificate-downloaded', 'certificate-voided'] },
  'web.scenario.0043': { journey: 'W05', checkpoints: ['guardian-registered'] },
  'web.scenario.0046': { journey: 'W07', checkpoints: ['restricted-navigation'] },
  'web.scenario.0047': { journey: 'W07', checkpoints: ['staff-registered'] },
  'web.scenario.0049': { journey: 'W07', checkpoints: ['staff-registered', 'staff-profile'] },
  'web.scenario.0052': { journey: 'W06', checkpoints: ['teacher-registered'] },
  'web.scenario.0056': { journey: 'W06', checkpoints: ['teacher-timetable'] },
  'web.scenario.0070': { journey: 'W13', checkpoints: ['announcement-created'] },
  'web.scenario.0072': { journey: 'W13', checkpoints: ['announcement-targeted'] },
  'web.scenario.0074': { journey: 'W13', checkpoints: ['announcement-published', 'inbox-read'] },
  'web.scenario.0080': { journey: 'W14', checkpoints: ['feedback-moderated'] },
  'web.scenario.0082': { journey: 'W14', checkpoints: ['feedback-moderated'] },
  'web.scenario.0083': { journey: 'W14', checkpoints: ['feedback-published'] },
  'web.scenario.0084': { journey: 'W19', checkpoints: ['incident-list'] },
  'web.scenario.0085': { journey: 'W19', checkpoints: ['incident-reported'] },
  'web.scenario.0086': { journey: 'W19', checkpoints: ['incident-edited', 'incident-resolved'] },
  'web.scenario.0087': { journey: 'W19', checkpoints: ['incident-resolved', 'incident-history'] },
  'web.scenario.0089': { journey: 'W04', checkpoints: ['student-roster'] },
  'web.scenario.0091': { journey: 'W04', checkpoints: ['class-student-create-dialog', 'second-registration'] },
  'web.scenario.0102': { journey: 'W11', checkpoints: ['lesson-scheduled'] },
  'web.scenario.0104': { journey: 'W11', checkpoints: ['log-saved', 'log-reopened'] },
  'web.scenario.0105': { journey: 'W08', checkpoints: ['subject-offered'] },
  'web.scenario.0111': { journey: 'W08', checkpoints: ['assessment-created'] },
  'web.scenario.0114': { journey: 'W10', checkpoints: ['grade-submitted'] },
  'web.scenario.0115': { journey: 'W09', checkpoints: ['attendance-editor', 'absence-recorded'] },
  'web.scenario.0117': { journey: 'W09', checkpoints: ['absence-corrected'] },
  'web.scenario.0119': { journey: 'W10', checkpoints: ['report-published'] },
  'web.scenario.0131': { journey: 'W12', checkpoints: ['student-invoiced'] },
  'web.scenario.0133': { journey: 'W12', checkpoints: ['payment-reconciled'] },
  'web.scenario.0162': { journey: 'W17', checkpoints: ['scale-created'] },
  'web.scenario.0163': { journey: 'W17', checkpoints: ['scale-created', 'scale-updated', 'grading-scale-deleted'] },
  'web.scenario.0182': { journey: 'W16', checkpoints: ['import-template', 'import-validated', 'import-executed', 'import-report', 'import-completed'] },
  'web.scenario.0192': { journey: 'W07', checkpoints: ['teacher-portal'] },
  'web.scenario.0195': { journey: 'W07', checkpoints: ['teacher-portal', 'teacher-direct-access'] },
  'web.scenario.0223': { journey: 'W04', checkpoints: ['student-roster'] },
  'web.scenario.0265': { journey: 'W04', checkpoints: ['directory-list'] },
  'web.scenario.0270': { journey: 'W04', checkpoints: ['student-profile'] },
  'web.scenario.0273': { journey: 'W19', checkpoints: ['incident-history'] },
  'web.scenario.0275': { journey: 'W05', checkpoints: ['guardian-invited'] },
  'web.scenario.0302': { journey: 'W04', checkpoints: ['student-create-dialog'] },
  'web.scenario.0303': { journey: 'W05', checkpoints: ['guardian-create-dialog'] },
  'web.scenario.0305': { journey: 'W06', checkpoints: ['teacher-create-dialog'] },
  'web.scenario.0338': { journey: 'W04', checkpoints: ['class-student-create-dialog'] },
  'web.student-profile.school.enrollments': { journey: 'W04', checkpoints: ['student-enrollment'] },
  'auth.testing.otp': { journey: 'W01', checkpoints: ['staff-dashboard', 'session-ended'] },
  'happy-path': { journey: 'W02', checkpoints: ['school-provisioned', 'provision-once'] },
  'operator-create-through-admin': { journey: 'A02', checkpoints: ['operator-created'] },
  'system-settings-revision-and-spark-block': { journey: 'A05', checkpoints: ['policy-recovered'] },
  'organization-membership-school-suspension-reactivation': { journey: 'A03', checkpoints: ['school-reactivated'] },
  'email-only-creation-invitation-and-revocation': { journey: 'A04', checkpoints: ['invitation-revoked'] },
  'integration-create-edit-rotate-revoke-secret-hygiene': { journey: 'A06', checkpoints: ['credential-revoked'] },
  'support-internal-note-and-owner-consent-required': { journey: 'A08', checkpoints: ['support-restricted'] },
  'account-diagnostics-session-revocation-audit': { journey: 'A07', checkpoints: ['session-revoked'] },
  'invited-school-onboarding-preferences-accepted-transfer': { journey: 'X01', checkpoints: ['school-provisioned', 'admin-provision-confirmed'] },
  'owner-consent-read-revoke-and-suspended-support': { journey: 'X04', checkpoints: ['support-revoked'] },
  'deactivated-operator-denied': { journey: 'A02', checkpoints: ['operator-deactivated'] },
  'required-mfa-enrollment-and-recovery': { journey: 'A09', checkpoints: ['mfa-recovered'] },
  'suite.owner-school-switching': { journey: 'W03', checkpoints: ['school-restored'] },
  'suite.account-settings-ui': { journey: 'W18', checkpoints: ['account-logout'] },
  'suite.inbox-pages-ui': { journey: 'W20', checkpoints: ['drawer-history'] },
}

export interface Responsibility {
  id: string
  application: string
  feature: string
  behavior: string
  layer: string
  required: boolean
  replacement: string
  candidate?: string
  checkpoints?: string[]
}
interface Source { id: string, endpoint?: string, action?: string, path?: string, feature?: string, coverage?: string }

function read(file: string): Source[] {
  return JSON.parse(readFileSync(resolve(catalog, file), 'utf8'))
}

// Existing assignments remain mandatory until every assertion has passed in its new owner.
export async function inventory(): Promise<Responsibility[]> {
  const onboarding = await import(resolve(catalog, 'onboarding/scenarios.ts'))
  const rows: Responsibility[] = []
  const { isExcludedMatrixRow } = await import(resolve(catalog, '../../scripts/qa-matrix-exclusions.ts'))
  function register(suite: string, source: Source[], application = 'webapp') {
    for (const row of source) {
      const match = candidates[row.id]
      let layer = row.coverage ?? (suite === 'screenshots' ? 'visual' : 'compatibility')
      let replacement = suite + '/' + row.id
      if (suite === 'provisioned' && row.endpoint && isExcludedMatrixRow(row)) {
        if (row.coverage === 'loader' && row.endpoint) {
          layer = 'unit'
          replacement = 'tests/unit/legacy-redirects.test.ts#' + new URL(row.endpoint, 'http://localhost').pathname
        }
        else {
          if (!match) throw new Error('Missing owner for excluded action ' + row.id)
          layer = 'integration'
          replacement = match.journey + '/' + match.checkpoints.join('+')
        }
      }
      rows.push({
        id: row.id, application, feature: row.feature ?? suite,
        behavior: row.action ?? row.path ?? row.id,
        layer, required: true, replacement,
        ...(match ? { candidate: match.journey, checkpoints: [...match.checkpoints] } : {}),
      })
    }
  }
  register('provisioned', read('features.json'))
  register('onboarding', onboarding.ONBOARDING_SCENARIOS)
  register('webadmin', read('webadmin/scenarios.json'), 'webadmin')
  register('screenshots', read('screenshots/surfaces.json'))
  register('availability', ['en', 'fr'].flatMap(lang => ['enabled', 'disabled', 'failed'].map(status => ({ id: lang + '.' + status }))))
  for (const suite of Object.keys(BROWSER_SUITE_DIRECTORIES))
    register(suite, [{ id: 'suite.' + suite }], suite === 'webadmin' ? 'webadmin' : 'webapp')
  return rows
}

function validOwner(row: Responsibility) {
  switch (row.layer) {
    case 'compatibility': {
      const suite = row.replacement.split('/')[0]!
      return Object.hasOwn(BROWSER_SUITE_DIRECTORIES, suite) && row.replacement === suite + '/' + row.id
    }
    case 'unit':
      return row.replacement.startsWith('tests/unit/legacy-redirects.test.ts#/')
    case 'integration':
      return !!row.candidate && row.replacement === row.candidate + '/' + row.checkpoints?.join('+')
    case 'visual':
      return row.replacement === 'screenshots/' + row.id
    default:
      return false
  }
}

export function assertRegistry(rows: Responsibility[], baseline: readonly string[]) {
  const registered = validateJourneys(journeys)
  const ids = new Set<string>()
  const owners = new Set<string>()
  if (baseline.length !== new Set(baseline).size) throw new Error('Duplicate baseline responsibility')
  for (const row of rows) {
    if (!row.id || !row.feature || !row.behavior || row.required !== true || !['webapp', 'webadmin'].includes(row.application) || !row.replacement || ids.has(row.id))
      throw new Error('Incomplete or duplicate coverage ' + row.id)
    if (owners.has(row.replacement)) throw new Error('Duplicate coverage owner ' + row.replacement)
    owners.add(row.replacement)
    if (row.candidate && !registered.has(row.candidate)) throw new Error('Unknown candidate ' + row.candidate)
    const match = candidates[row.id]
    if (!match && (row.candidate || row.checkpoints)) throw new Error('Unregistered candidate ' + row.id)
    if (match && (match.journey !== row.candidate || !match.checkpoints.length
      || JSON.stringify(row.checkpoints) !== JSON.stringify(match.checkpoints)))
      throw new Error('Missing candidate assertions for ' + row.id)
    if (!validOwner(row)) throw new Error('Invalid coverage owner for ' + row.id)
    ids.add(row.id)
  }
  for (const id of baseline)
    if (!ids.has(id)) throw new Error('Retired without verified replacement ' + id)
  if (ids.size !== baseline.length) throw new Error('Register new coverage responsibilities')
  for (const id of Object.keys(candidates))
    if (!ids.has(id)) throw new Error('Unknown original responsibility ' + id)
}

export function scheduled(suite?: string) {
  validateJourneys(journeys)
  return journeys.filter(row => !suite || row.suite === suite)
}

interface Spec {
  title: string
  tests: { annotations?: { type: string, description?: string }[], projectName: string, status: string, expectedStatus: string, results: { status: string, duration: number }[] }[]
}
interface Group { specs: Spec[], suites?: Group[] }
interface Report { suites: Group[], errors: unknown[] }

function specs(group: Group): Spec[] {
  return [...group.specs, ...(group.suites ?? []).flatMap(specs)]
}

function passedOnce(spec: Spec) {
  const test = spec.tests[0]
  const result = test?.results[0]
  if (!test || spec.tests.length !== 1 || test.status !== 'expected' || test.expectedStatus !== 'passed'
    || test.results.length !== 1 || result?.status !== 'passed')
    throw new Error('Incomplete or retried test ' + spec.title)
  return { test, result }
}

export function requiredCheckpoints(id: string) {
  return [...new Set(Object.values(candidates).filter(row => row.journey === id).flatMap(row => row.checkpoints))]
}

/** Require an exact match and a single successful, non-retried execution for each scheduled ID. */
export function verifyReport(report: Report, suite?: string) {
  const expected = new Map(scheduled(suite).map(row => [row.id, row.suite]))
  if (!expected.size || report.errors.length) throw new Error('No journeys or runner error')
  const passed: { id: string, durationMs: number, checkpoints: string[] }[] = []
  for (const spec of report.suites.flatMap(specs)) {
    const id = spec.title.split(' ')[0]!
    const { test, result } = passedOnce(spec)
    if (expected.get(id) !== test.projectName || !expected.delete(id))
      throw new Error('Unexpected, incomplete or duplicate journey ' + id)
    const observed = new Set(test.annotations?.filter(item => item.type === 'checkpoint').map(item => item.description))
    const required = requiredCheckpoints(id)
    for (const name of required) {
      if (!observed.has(name)) throw new Error('Missing assertion checkpoint ' + id + '/' + name)
    }
    passed.push({ id, durationMs: result.duration, checkpoints: required })
  }
  if (expected.size) throw new Error('Missing journeys ' + [...expected.keys()].join(', '))
  return passed
}

// Keep this contract independent of the screenshot calls so deleting a comparison fails the run.
const surfaces = {
  Attendance: ['attendance-create-software', 'attendance-day-software', 'attendance-edit-software'],
  Calendar: ['academic-period', 'grade-scale-list', 'grade-scale-editor'],
  Communications: ['school-conversation', 'personal-notice'],
  Document: ['school-stamp', 'student-certificate'],
  Feedback: ['family-moderation', 'family-results'],
  Finance: ['record-payment', 'finance-checks'],
  Grading: ['grade-entry', 'report-published'],
  Import: ['student-import-preview', 'student-import-completed'],
  Incident: ['school-incident', 'resolved-incident'],
  Visual: [
    'admin-login', 'staff-login', 'admin-workspace',
    'staff-workspace', 'student-profile', 'student-enrollments',
    'guardian-profile', 'teacher-assignments', 'teacher-timetable',
    'staff-permissions', 'class-edit', 'class-teaching',
    'assessment-create',
  ],
  Timetable: ['logbook-editor', 'logbook-saved'],
}

export function visualMatrix() {
  const matrix = new Map<string, string[]>()
  for (const [group, names] of Object.entries(surfaces)) {
    for (const width of [390, 820, 1440]) {
      for (const language of ['en', 'fr']) {
        for (const scheme of ['light', 'dark']) {
          const key = [width, language, scheme].join('-')
          matrix.set(group + ' comparison ' + key, names.map(name => name + '-' + key))
        }
      }
    }
  }
  return matrix
}

export function verifyVisualReport(report: Report, capture = false) {
  if (report.errors.length) throw new Error('Visual runner error')
  const expected = visualMatrix()
  const completed: string[] = []
  for (const spec of report.suites.flatMap(specs)) {
    const { test } = passedOnce(spec)
    const names = expected.get(spec.title)
    if (test.projectName !== 'visual' || !names || !expected.delete(spec.title))
      throw new Error('Unexpected or duplicate visual test ' + spec.title)
    const pending = new Set(names)
    for (const { type, description } of test.annotations ?? []) {
      if (type !== 'comparison' && type !== 'capture') continue
      if (type !== (capture ? 'capture' : 'comparison') || !description || !pending.delete(description))
        throw new Error('Invalid visual evidence for ' + spec.title)
    }
    if (pending.size) throw new Error('Missing screenshots for ' + spec.title)
    completed.push(...names)
  }
  if (expected.size) throw new Error('Missing visual tests')
  return completed.sort()
}
