import type { Scenario } from '../fixtures/browser'
import { expect } from '../fixtures/browser'
import { registerStudent } from '../fixtures/student'

export async function openSchool(scenario: Scenario, language: 'en' | 'fr', viewport: { width: number, height: number }, colorScheme: 'light' | 'dark') {
  const page = await scenario.open(language)
  await page.setViewportSize(viewport)
  await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
  await page.goto(`${scenario.staff}/login`)
  const field = page.locator('[data-testid="auth-identifier"]:visible')
  await expect(field).toBeVisible()
  await page.waitForLoadState('networkidle')
  await field.fill('invited-school-owner@edaya.test')
  const submit = page.locator('[data-testid="auth-submit"]:visible')
  await submit.click()
  await page.getByTestId('auth-test-reveal').click()
  await page.getByTestId('auth-test-entered').waitFor()
  await submit.click()
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.locator('#school-health-title')).toBeVisible()
  return page
}

export async function schoolWithStudent(scenario: Scenario, language: 'en' | 'fr', viewport: { width: number, height: number }, colorScheme: 'light' | 'dark') {
  const page = await openSchool(scenario, language, viewport, colorScheme)
  const { id, classId } = await registerStudent(page, `${scenario.staff}/school/students`)
  return { page, id, classId }
}
