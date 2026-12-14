import { expect, test } from '../fixtures/browser'
import { planLesson, saveTeachingLog } from '../fixtures/timetable'
import { compare, viewports } from './compare'
import { openSchool } from './school'

test.use({ seed: 'staff', launchOptions: { args: ['--disable-gpu-rasterization', '--disable-partial-raster'] } })
for (const viewport of viewports) {
  for (const language of ['en', 'fr'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const key = [viewport.width, language, colorScheme].join('-')
      test(`Timetable comparison ${key}`, async ({ scenario }) => {
        const page = await openSchool(scenario, language, viewport, colorScheme)
        const lesson = await planLesson(page, scenario.staff)
        await expect(page.locator('[aria-live="polite"] > [role="status"]')).toHaveCount(0)
        await page.waitForLoadState('networkidle')
        await compare(page, `logbook-editor-${key}`)
        await saveTeachingLog(page, lesson)
        await page.waitForLoadState('networkidle')
        await compare(page, `logbook-saved-${key}`)
      })
    }
  }
}
