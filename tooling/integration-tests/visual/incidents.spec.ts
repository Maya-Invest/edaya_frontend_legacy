import { test } from '../fixtures/browser'
import { reportIncident, resolveIncident } from '../fixtures/incidents'
import { compare, viewports } from './compare'
import { openSchool } from './school'

test.use({ seed: 'staff', launchOptions: { args: ['--disable-gpu-rasterization', '--disable-partial-raster'] } })
for (const viewport of viewports) {
  for (const language of ['en', 'fr'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const key = [viewport.width, language, colorScheme].join('-')
      test(`Incident comparison ${key}`, async ({ scenario }) => {
        const page = await openSchool(scenario, language, viewport, colorScheme)
        const { detail } = await reportIncident(page, scenario.staff)
        await page.waitForLoadState('networkidle')
        await compare(page, `school-incident-${key}`)
        await resolveIncident(page, detail)
        await page.waitForLoadState('networkidle')
        await compare(page, `resolved-incident-${key}`)
      })
    }
  }
}
