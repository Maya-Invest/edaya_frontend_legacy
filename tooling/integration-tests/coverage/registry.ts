import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { BROWSER_SUITE_DIRECTORIES } from '../../repo/ops/browser-suites'
import assignments from '../../../apps/webapp/tests/fixtures/frontend-owners.json'
import journeys from './journeys.json'

const unitOwners: Record<string, string> = assignments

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
  for (const [prefix, count] of [['W', 38], ['A', 11], ['X', 5]] as const) {
    for (let ordinal = 1; ordinal <= count; ordinal++) {
      const id = prefix + String(ordinal).padStart(2, '0')
      if (!registered.has(id))
        throw new Error('Missing required journey ' + id)
    }
  }
  return registered
}

const candidates: Record<string, { journey: string, checkpoints: string[] }> = {
  'en.enabled': { journey: 'W21', checkpoints: ['en.enabled'] },
  'fr.enabled': { journey: 'W21', checkpoints: ['fr.enabled'] },
  'en.disabled': { journey: 'W22', checkpoints: ['en.disabled'] },
  'fr.disabled': { journey: 'W22', checkpoints: ['fr.disabled'] },
  'en.failed': { journey: 'W23', checkpoints: ['en.failed'] },
  'fr.failed': { journey: 'W23', checkpoints: ['fr.failed'] },
  'web.scenario.0005': { journey: 'W03', checkpoints: ['school-restored'] },
  'web.scenario.0006': { journey: 'W03', checkpoints: ['school-restored'] },
  'web.scenario.0008': { journey: 'W18', checkpoints: ['preferences-open'] },
  'web.scenario.0009': { journey: 'W18', checkpoints: ['account-logout'] },
  'web.scenario.0010': { journey: 'W01', checkpoints: ['account-deep-link'] },
  'web.scenario.0018': { journey: 'W18', checkpoints: ['preferences-open'] },
  'web.scenario.0019': { journey: 'W18', checkpoints: ['preferences-restored'] },
  'web.scenario.0039': { journey: 'W04', checkpoints: ['student-enrollment'] },
  'web.scenario.0154': { journey: 'W08', checkpoints: ['capacity-persisted'] },
  'web.scenario.0351': { journey: 'W08', checkpoints: ['capacity-persisted'] },
  'web.scenario.0364': { journey: 'W01', checkpoints: ['account-deep-link'] },
  'web.scenario.0395': { journey: 'W07', checkpoints: ['dashboard-link'] },
  'provision-double-submit': { journey: 'W02', checkpoints: ['provision-once'] },
  'invited-staff': { journey: 'W07', checkpoints: ['restricted-navigation'] },
  'auth.account.security': { journey: 'W18', checkpoints: ['account-logout'] },
  'web.messaging.2': { journey: 'W13', checkpoints: ['conversation-reopened'] },
  'web.scenario.0304': { journey: 'W07', checkpoints: ['staff-registered'] },
  'web.scenario.0309': { journey: 'W13', checkpoints: ['announcement-created'] },
  'web.scenario.0311': { journey: 'W19', checkpoints: ['incident-reported'] },
  'web.scenario.0325': { journey: 'W13', checkpoints: ['announcement-targeted'] },
  'web.scenario.0326': { journey: 'W13', checkpoints: ['announcement-published'] },
  'web.scenario.0336': { journey: 'W19', checkpoints: ['incident-edited'] },
  'web.scenario.0337': { journey: 'W19', checkpoints: ['incident-resolved'] },
  'web.scenario.0340': { journey: 'W12', checkpoints: ['student-invoiced'] },
  'web.scenario.0341': { journey: 'W12', checkpoints: ['student-invoiced'] },
  'web.scenario.0342': { journey: 'W12', checkpoints: ['student-invoiced'] },
  'web.scenario.0128': { journey: 'W12', checkpoints: ['student-invoiced'] },
  'web.scenario.0132': { journey: 'W12', checkpoints: ['student-invoiced'] },
  'web.scenario.0135': { journey: 'W12', checkpoints: ['payment-reconciled'] },
  'web.scenario.0107': { journey: 'W08', checkpoints: ['subject-offered'] },
  'web.scenario.0177': { journey: 'W16', checkpoints: ['import-template'] },
  'web.scenario.0264': { journey: 'W06', checkpoints: ['teacher-timetable'] },
  'web.scenario.0246': { journey: 'W13', checkpoints: ['inbox-opened'] },
  'web.scenario.0239': { journey: 'W01', checkpoints: ['staff-dashboard'] },
  'web.scenario.0285': { journey: 'W19', checkpoints: ['incident-reported'] },
  'web.messaging.1': { journey: 'W24', checkpoints: ['web.messaging.1'] },
  'web.scenario.0245': { journey: 'W24', checkpoints: ['web.scenario.0245'] },
  'web.scenario.0248': { journey: 'W24', checkpoints: ['web.scenario.0248'] },
  'web.scenario.0249': { journey: 'W24', checkpoints: ['web.scenario.0249'] },
  'web.scenario.0250': { journey: 'W24', checkpoints: ['web.scenario.0250'] },
  'web.scenario.0255': { journey: 'W24', checkpoints: ['web.scenario.0255'] },
  'web.scenario.0257': { journey: 'W24', checkpoints: ['web.scenario.0257'] },
  'web.scenario.0274': { journey: 'W24', checkpoints: ['web.scenario.0274'] },
  'web.scenario.0280': { journey: 'W24', checkpoints: ['web.scenario.0280'] },
  'web.scenario.0284': { journey: 'W24', checkpoints: ['web.scenario.0284'] },
  'web.scenario.0198': { journey: 'W25', checkpoints: ['web.scenario.0198'] },
  'web.scenario.0199': { journey: 'W25', checkpoints: ['web.scenario.0199'] },
  'web.scenario.0204': { journey: 'W25', checkpoints: ['web.scenario.0204'] },
  'web.scenario.0206': { journey: 'W25', checkpoints: ['web.scenario.0206'] },
  'web.scenario.0207': { journey: 'W25', checkpoints: ['web.scenario.0207'] },
  'web.scenario.0211': { journey: 'W25', checkpoints: ['web.scenario.0211'] },
  'web.scenario.0212': { journey: 'W25', checkpoints: ['web.scenario.0212'] },
  'web.scenario.0214': { journey: 'W25', checkpoints: ['web.scenario.0214'] },
  'web.scenario.0408': { journey: 'W25', checkpoints: ['web.scenario.0408'] },
  'web.scenario.0216': { journey: 'W26', checkpoints: ['web.scenario.0216'] },
  'web.scenario.0218': { journey: 'W26', checkpoints: ['web.scenario.0218'] },
  'web.scenario.0220': { journey: 'W26', checkpoints: ['web.scenario.0220'] },
  'web.scenario.0232': { journey: 'W26', checkpoints: ['web.scenario.0232'] },
  'web.scenario.0235': { journey: 'W26', checkpoints: ['web.scenario.0235'] },
  'web.scenario.0241': { journey: 'W26', checkpoints: ['web.scenario.0241'] },
  'web.scenario.0242': { journey: 'W26', checkpoints: ['web.scenario.0242'] },
  'web.scenario.0243': { journey: 'W26', checkpoints: ['web.scenario.0243'] },
  'web.finance.restructure.2': { journey: 'W26', checkpoints: ['web.finance.restructure.2'] },
  'web.scenario.0247': { journey: 'W27', checkpoints: ['web.scenario.0247'] },
  'web.scenario.0396': { journey: 'W27', checkpoints: ['web.scenario.0396'] },
  'web.scenario.0397': { journey: 'W27', checkpoints: ['web.scenario.0397'] },
  'web.configuration.family-feedback-templates.direct': { journey: 'W27', checkpoints: ['web.configuration.family-feedback-templates.direct'] },
  'web.configuration.notification-log.navigation': { journey: 'W27', checkpoints: ['web.configuration.notification-log.navigation'] },
  'web.administration.ownership.direct': { journey: 'W27', checkpoints: ['web.administration.ownership.direct'] },
  'web.administration.school.direct': { journey: 'W27', checkpoints: ['web.administration.school.direct'] },
  'web.administration.support.direct': { journey: 'W27', checkpoints: ['web.administration.support.direct'] },
  'web.scenario.0202': { journey: 'W28', checkpoints: ['web.scenario.0202'] },
  'web.scenario.0203': { journey: 'W28', checkpoints: ['web.scenario.0203'] },
  'web.scenario.0205': { journey: 'W28', checkpoints: ['web.scenario.0205'] },
  'web.configuration.academic-disciplines.page': { journey: 'W28', checkpoints: ['web.configuration.academic-disciplines.page'] },
  'web.configuration.placement-statuses.page': { journey: 'W28', checkpoints: ['web.configuration.placement-statuses.page'] },
  'web.configuration.staff-roles.page': { journey: 'W28', checkpoints: ['web.configuration.staff-roles.page'] },
  'web.scenario.0306': { journey: 'W29', checkpoints: ['web.scenario.0306'] },
  'web.scenario.0310': { journey: 'W29', checkpoints: ['web.scenario.0310'] },
  'web.scenario.0346': { journey: 'W29', checkpoints: ['web.scenario.0346'] },
  'web.scenario.0347': { journey: 'W29', checkpoints: ['web.scenario.0347'] },
  'web.scenario.0361': { journey: 'W29', checkpoints: ['web.scenario.0361'] },
  'web.scenario.0362': { journey: 'W29', checkpoints: ['web.scenario.0362'] },
  'web.scenario.0363': { journey: 'W29', checkpoints: ['web.scenario.0363'] },
  'web.scenario.0399': { journey: 'W29', checkpoints: ['web.scenario.0399'] },
  'web.finance.restructure.7': { journey: 'W29', checkpoints: ['web.finance.restructure.7'] },
  'web.configuration.family-feedback-templates.modal.create': { journey: 'W29', checkpoints: ['web.configuration.family-feedback-templates.modal.create'] },
  'web.scenario.0348': { journey: 'W30', checkpoints: ['web.scenario.0348'] },
  'web.scenario.0349': { journey: 'W30', checkpoints: ['web.scenario.0349'] },
  'web.scenario.0350': { journey: 'W30', checkpoints: ['web.scenario.0350'] },
  'web.scenario.0353': { journey: 'W30', checkpoints: ['web.scenario.0353'] },
  'web.scenario.0355': { journey: 'W30', checkpoints: ['web.scenario.0355'] },
  'web.scenario.0358': { journey: 'W30', checkpoints: ['web.scenario.0358'] },
  'web.scenario.0360': { journey: 'W30', checkpoints: ['web.scenario.0360'] },
  'web.scenario.0405': { journey: 'W30', checkpoints: ['web.scenario.0405'] },
  'web.report.modules.module-create': { journey: 'W30', checkpoints: ['web.report.modules.module-create'] },
  'web.report.modules.report-settings': { journey: 'W30', checkpoints: ['web.report.modules.report-settings'] },
  'web.scenario.0051': { journey: 'W24', checkpoints: ['web.scenario.0257'] },
  'web.scenario.0061': { journey: 'W24', checkpoints: ['web.scenario.0249'] },
  'web.scenario.0100': { journey: 'W26', checkpoints: ['web.scenario.0235'] },
  'web.scenario.0126': { journey: 'W26', checkpoints: ['web.scenario.0241'] },
  'web.scenario.0130': { journey: 'W26', checkpoints: ['web.scenario.0243'] },
  'web.scenario.0152': { journey: 'W25', checkpoints: ['web.scenario.0199'] },
  'web.scenario.0156': { journey: 'W25', checkpoints: ['web.scenario.0214'] },
  'web.scenario.0167': { journey: 'W25', checkpoints: ['web.scenario.0212'] },
  'web.scenario.0168': { journey: 'W28', checkpoints: ['web.scenario.0205'] },
  'web.scenario.0171': { journey: 'W28', checkpoints: ['web.scenario.0203'] },
  'web.scenario.0173': { journey: 'W25', checkpoints: ['web.scenario.0198'] },
  'web.scenario.0176': { journey: 'W27', checkpoints: ['web.scenario.0396'] },
  'web.scenario.0178': { journey: 'W27', checkpoints: ['web.scenario.0397'] },
  'web.finance.restructure.1': { journey: 'W26', checkpoints: ['web.finance.restructure.2'] },
  'invalid-invite': { journey: 'W31', checkpoints: ['invalid-link'] },
  'invite-expired': { journey: 'W31', checkpoints: ['expired-link'] },
  'invite-revoked': { journey: 'W31', checkpoints: ['revoked-link'] },
  'invite-already-accepted': { journey: 'W31', checkpoints: ['consumed-link'] },
  'invited-teacher': { journey: 'W32', checkpoints: ['mobile-handoff'] },
  'invited-guardian': { journey: 'W32', checkpoints: ['mobile-handoff'] },
  'invite-wrong-account': { journey: 'W32', checkpoints: ['wrong-account'] },
  'invited-staff-existing': { journey: 'W32', checkpoints: ['existing-account'] },
  'api-unavailable-banner': { journey: 'W33', checkpoints: ['offline-banner'] },
  'web.scenario.0286': { journey: 'W34', checkpoints: ['account-security'] },
  'owner-relogin': { journey: 'W34', checkpoints: ['owner-relogin'] },
  'non-operator-denied': { journey: 'A11', checkpoints: ['non-operator'] },
  'bootstrap-login-directory-deep-link-refresh': { journey: 'A11', checkpoints: ['directory-refresh'] },
  'wizard-step-interactions': { journey: 'W02', checkpoints: ['school-provisioned'] },
  'owner-wizard-resume': { journey: 'W02', checkpoints: ['onboarding-resumed'] },
  'web.scenario.0036': { journey: 'W19', checkpoints: ['incident-reported', 'incident-history'] },
  'web.scenario.0045': { journey: 'W05', checkpoints: ['guardian-invited'] },
  'web.scenario.0109': { journey: 'W11', checkpoints: ['log-saved', 'log-reopened'] },
  'web.scenario.0146': { journey: 'W03', checkpoints: ['school-restored'] },
  'web.scenario.0149': { journey: 'W25', checkpoints: ['web.scenario.0408'] },
  'web.scenario.0007': { journey: 'W37', checkpoints: ['locale-switch'] },
  'web.scenario.0012': { journey: 'W37', checkpoints: ['dashboard-students'] },
  'audited-notification-api-without-school-context': { journey: 'A02', checkpoints: ['platform-notifications'] },
  'app-granted-operator-mobile-permission-gate': { journey: 'A02', checkpoints: ['mobile-permission-gate'] },
  'invited-staff-relogin': { journey: 'W07', checkpoints: ['staff-relogin'] },
  'login-signup-ui': { journey: 'W36', checkpoints: ['email-proof'] },
  'signup-cross-tab': { journey: 'W36', checkpoints: ['second-tab'] },
  'provision-bootstrap-retry': { journey: 'W35', checkpoints: ['bootstrap-recovered'] },
  'web.scenario.0004': { journey: 'W07', checkpoints: ['restricted-finance'] },
  'web.scenario.0148': { journey: 'W28', checkpoints: ['catalog-list'] },
  'invited-staff-second-school': { journey: 'W38', checkpoints: ['staff-registered', 'staff-profile', 'second-staff-profile'] },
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

// A suite result summarizes several interactions. Require the whole set of
// applicable journeys, in addition to the original real-backend suite result.
const suiteJourneys: Record<string, string[]> = {
  'suite.availability': ['W21', 'W22', 'W23'],
  'suite.onboarding': ['W01', 'W02', 'W31', 'W32', 'W33', 'W34', 'W35', 'W36', 'W38', 'X01', 'X05'],
  'suite.provisioned': journeys.filter(row => row.suite === 'webapp').map(row => row.id),
  'suite.webadmin': journeys.filter(row => row.suite !== 'webapp').map(row => row.id),
  'suite.demo': ['W01', 'W03', 'W04', 'W06', 'W09', 'W10', 'W11', 'W12', 'W13'],
  'suite.student-profile': ['W04', 'W05', 'W10', 'W20'],
  'suite.grading-entry': ['W08', 'W10', 'W20'],
  'suite.school-year-switcher': ['W03', 'W38'],
  'suite.shared-design': ['W18', 'W20', 'W29', 'W30', 'W32', 'A02', 'A10'],
  'suite.guardian-profile': ['W05', 'W24', 'W29'],
  'suite.subject-enrollment': ['W04', 'W08', 'W26'],
  'suite.imports-ui': ['W16', 'W27'],
  'suite.notification-log-ui': ['W27'],
  'suite.messaging-ui': ['W13', 'W24'],
  'suite.family-feedback-ui': ['W14', 'W27'],
  'suite.permission-profiles': ['W07', 'W25', 'W38'],
  'suite.teacher-tabs': ['W06', 'W07', 'W11'],
  'suite.attendance-ui': ['W09', 'W24'],
  'suite.assessment-permissions': ['W07', 'W08', 'W10', 'W20'],
  'suite.grading-configuration': ['W17', 'W25', 'W30'],
  'suite.timetable-selection': ['W06', 'W11', 'W27'],
}

export interface Responsibility {
  id: string
  application: string
  feature: string
  behavior: string
  layer: string
  required: boolean
  replacement: string
  unit?: string
  suiteJourneys?: string[]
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
        ...(suiteJourneys[row.id] ? { suiteJourneys: [...suiteJourneys[row.id]!] } : {}),
        ...(unitOwners[row.id] ? { unit: unitOwners[row.id] } : {}),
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
    if (row.unit !== unitOwners[row.id] || (row.unit && (row.application !== 'webapp' || !/^tests\/(?:unit|lib|routes)\/.+\.test\.ts#.+$/.test(row.unit))))
      throw new Error('Invalid frontend unit assignment for ' + row.id)
    const match = candidates[row.id]
    const group = suiteJourneys[row.id]
    if (JSON.stringify(group) !== JSON.stringify(row.suiteJourneys)
      || (group && (!row.id.startsWith('suite.') || !group.length || new Set(group).size !== group.length || group.some(id => !registered.has(id)))))
      throw new Error('Invalid frontend suite assignment for ' + row.id)
    if (row.layer === 'compatibility' && !row.unit && !match && !group)
      throw new Error('Missing frontend coverage for ' + row.id)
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
  for (const id of [...Object.keys(candidates), ...Object.keys(unitOwners), ...Object.keys(suiteJourneys)])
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
