import { test } from '../fixtures/browser'
import { publish, readNotice, respond } from '../fixtures/communications'
import { compare, viewports } from './compare'
import { openSchool } from './school'

test.use({ seed: 'staff', launchOptions: { args: ['--disable-gpu-rasterization', '--disable-partial-raster'] } })
for (const viewport of viewports) {
  for (const language of ['en', 'fr'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const key = [viewport.width, language, colorScheme].join('-')
      test(`Communications comparison ${key}`, async ({ scenario }) => {
        const page = await openSchool(scenario, language, viewport, colorScheme)
        const id = await publish(page, scenario.staff)
        await respond(page, scenario.staff)
        await page.waitForLoadState('networkidle')
        await compare(page, `school-conversation-${key}`)
        await readNotice(page, scenario.staff, id)
        await page.waitForLoadState('networkidle')
        await compare(page, `personal-notice-${key}`)
      })
    }
  }
}
