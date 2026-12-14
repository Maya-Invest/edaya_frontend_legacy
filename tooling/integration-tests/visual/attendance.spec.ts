import { openDailyRollCall } from '../fixtures/attendance'
import { expect, test } from '../fixtures/browser'
import { compare, viewports } from './compare'
import { schoolWithStudent } from './school'

// The original French mobile dialog has nondeterministic GPU border rounding.
// Capture and compare these surfaces with software rasterization and exact PNG hashes.
test.use({ seed: 'staff', launchOptions: { args: ['--disable-gpu-rasterization', '--disable-partial-raster'] } })
for (const viewport of viewports) {
  for (const language of ['en', 'fr'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const key = [viewport.width, language, colorScheme].join('-')
      test(`Attendance comparison ${key}`, async ({ scenario }) => {
        const { page, id, classId } = await schoolWithStudent(scenario, language, viewport, colorScheme)
        await openDailyRollCall(page, scenario.staff, classId, id)
        await page.waitForLoadState('networkidle')
        await compare(page, `attendance-create-software-${key}`)
        await page.getByTestId('form-modal-submit').click()
        const row = page.getByRole('listitem').filter({ hasText: 'Noa Diop' })
        await expect(row).toContainText('Absent')
        await expect(page).toHaveURL(url => decodeURIComponent(url.pathname).endsWith(`/attendance/daily:${classId}:2026-12-13`))
        await expect(page.locator('[aria-live="polite"] > [role="status"]')).toHaveCount(0)
        await page.waitForLoadState('networkidle')
        await compare(page, `attendance-day-software-${key}`)
        await row.getByRole('button', { name: /^(Edit|Modifier)$/ }).click()
        const status = page.getByTestId('attendance-status-select')
        await expect(status).toContainText('Absent')
        await expect(status).toBeFocused()
        await page.waitForLoadState('networkidle')
        // The dialog can still be animating after the last network request.
        await page.evaluate(async () => {
          await Promise.allSettled(document.getAnimations()
            .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
            .map(animation => animation.finished))
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        })
        await compare(page, `attendance-edit-software-${key}`)
      })
    }
  }
}
