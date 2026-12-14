import { test } from '../fixtures/browser'
import { executeImport, reviewImport } from '../fixtures/imports'
import { compare, viewports } from './compare'
import { openSchool } from './school'

test.use({ seed: 'staff', launchOptions: { args: ['--disable-gpu-rasterization', '--disable-partial-raster'] } })
for (const viewport of viewports) {
  for (const language of ['en', 'fr'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const key = [viewport.width, language, colorScheme].join('-')
      test(`Import comparison ${key}`, async ({ scenario }) => {
        const page = await openSchool(scenario, language, viewport, colorScheme)
        await reviewImport(page, scenario.staff)
        await page.waitForLoadState('networkidle')
        await compare(page, `student-import-preview-${key}`)
        await executeImport(page)
        await page.waitForLoadState('networkidle')
        await compare(page, `student-import-completed-${key}`)
      })
    }
  }
}
