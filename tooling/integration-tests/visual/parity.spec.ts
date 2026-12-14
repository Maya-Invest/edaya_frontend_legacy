import { openAssessment } from '../fixtures/academics'
import { expect, test } from '../fixtures/browser'
import { registerGuardian } from '../fixtures/guardian'
import { inviteColleague } from '../fixtures/staff'
import { registerStudent } from '../fixtures/student'
import { assignTeacher } from '../fixtures/teacher'

import { compare, viewports } from './compare'

test.use({ seed: 'staff' })
for (const viewport of viewports) {
  for (const language of ['en', 'fr'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const key = [viewport.width, language, colorScheme].join('-')
      test(`Visual comparison ${key}`, async ({ scenario }) => {
        // This group performs two sign-ins and compares 13 distinct surfaces.
        // Keep the normal per-action and expectation deadlines.
        test.setTimeout(75_000)
        for (const app of ['admin', 'staff'] as const) {
          const page = await scenario.open(language)
          await page.setViewportSize(viewport)
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
          await page.goto(`${scenario[app]}/login`)
          const admin = app === 'admin'
          const field = admin ? page.getByRole('textbox').first() : page.locator('[data-testid="auth-identifier"]:visible')
          await expect(field).toBeVisible()
          await page.waitForLoadState('networkidle')
          await compare(page, `${app}-login-${key}`)
          await field.fill(admin ? 'admin@edaya.test' : 'invited-school-owner@edaya.test')
          const submit = admin ? page.getByRole('button', { name: /^(Continue|Continuer)$/ }) : page.locator('[data-testid="auth-submit"]:visible')
          await submit.click()
          await page.getByTestId('auth-test-reveal').click()
          await page.getByTestId('auth-test-entered').waitFor()
          await submit.click()
          if (admin) {
            await expect(page.getByRole('heading', { name: /Platform usage|Utilisation de la plateforme/ })).toBeVisible()
            await expect(page.locator('a[href*="retryable=true"] strong')).toHaveText('0')
            await expect(page.getByText(/Daily figures|Chiffres par jour/)).toBeVisible()
          }
          else {
            await expect(page).toHaveURL(/\/dashboard/)
            await expect(page.locator('#school-health-title')).toBeVisible()
            await expect(page.getByTestId('academic-period-trigger')).toBeEnabled()
          }
          await compare(page, `${app}-workspace-${key}`)
          if (!admin) {
            const directory = `${scenario.staff}/school/students`
            const { id } = await registerStudent(page, directory)
            for (const tab of ['profile', 'enrollments']) {
              await page.goto(`${directory}/${id}/${tab}`)
              const detail = tab === 'profile' ? 'student-profile' : 'student-placement-date'
              await expect(page.getByTestId(detail)).toBeVisible()
              await page.waitForLoadState('networkidle')
              await compare(page, `student-${tab}-${key}`)
            }
            const { account } = await registerGuardian(page, `${scenario.staff}/school/guardians`)
            await page.reload()
            await expect(account.locator('button[id$="-send"]')).toBeVisible()
            await page.waitForLoadState('networkidle')
            await compare(page, `guardian-profile-${key}`)
            const tabs = await assignTeacher(page, `${scenario.staff}/school/teachers`)
            await page.waitForLoadState('networkidle')
            await compare(page, `teacher-assignments-${key}`)
            await tabs.getByRole('link', { name: /^(Timetable|Emploi du temps)$/ }).click()
            await expect(page.getByTestId('teacher-timetable-session')).toContainText('Class meeting')
            await page.waitForLoadState('networkidle')
            await compare(page, `teacher-timetable-${key}`)
            await inviteColleague(page, scenario.staff)
            await page.waitForLoadState('networkidle')
            await compare(page, `staff-permissions-${key}`)
            const classId = '00000000-0000-4000-8000-000000000020'
            await page.goto(`${scenario.staff}/configuration/structure/classes/${classId}/profile?modal=edit`)
            await expect(page.getByTestId('form-modal').getByRole('spinbutton')).toHaveValue('30')
            await page.waitForLoadState('networkidle')
            await compare(page, `class-edit-${key}`)
            await page.goto(`${scenario.staff}/classes/${classId}/teaching`)
            const offer = page.getByText(/(?:offered in class|proposée en classe):\s*(?:off|non|no)/i).first()
            await expect(offer).toBeVisible()
            await page.waitForLoadState('networkidle')
            await compare(page, `class-teaching-${key}`)
            await offer.click()
            await expect(page.getByText(/(?:offered in class|proposée en classe):\s*(?:on|oui|yes)/i).first()).toBeVisible()
            await openAssessment(page, `${scenario.staff}/classes/${classId}`)
            await expect(page.getByTestId('assessment-subject-select')).toBeVisible()
            await page.waitForLoadState('networkidle')
            await compare(page, `assessment-create-${key}`)
          }
        }
      })
    }
  }
}
