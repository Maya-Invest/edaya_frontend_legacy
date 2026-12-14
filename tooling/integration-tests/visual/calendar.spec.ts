import { expect, test } from '../fixtures/browser'
import { configureScale, reviewPeriod, savePeriod } from '../fixtures/calendar'
import { compare, viewports } from './compare'
import { openSchool } from './school'

test.use({ seed: 'staff', launchOptions: { args: ['--disable-gpu-rasterization', '--disable-partial-raster'] } })
for (const viewport of viewports) {
  for (const language of ['en', 'fr'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const key = [viewport.width, language, colorScheme].join('-')
      test(`Calendar comparison ${key}`, async ({ scenario }) => {
        const page = await openSchool(scenario, language, viewport, colorScheme)
        await reviewPeriod(page, scenario.staff)
        await page.waitForLoadState('networkidle')
        await compare(page, `academic-period-${key}`)
        await savePeriod(page)
        const id = await configureScale(page, scenario.staff)
        await page.waitForLoadState('networkidle')
        await compare(page, `grade-scale-list-${key}`)
        await page.goto(`${scenario.staff}/configuration/grade-scales?modal=edit&modalTarget=${id}`)
        await expect(page.getByTestId('form-modal').locator('input').first()).toHaveValue('Language proficiency')
        await page.waitForLoadState('networkidle')
        // Recreate the reviewed pointer position after the preceding save and reload.
        await page.mouse.move(0, 0)
        await page.getByTestId('form-modal-submit').hover()
        await page.evaluate(async () => {
          await Promise.allSettled(document.getAnimations()
            .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
            .map(animation => animation.finished))
        })
        await compare(page, `grade-scale-editor-${key}`)
      })
    }
  }
}
