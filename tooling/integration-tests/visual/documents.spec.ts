import { test } from '../fixtures/browser'
import { inspectCertificate, uploadStamp } from '../fixtures/documents'
import { compare, viewports } from './compare'
import { openSchool } from './school'

test.use({ seed: 'staff', launchOptions: { args: ['--disable-gpu-rasterization', '--disable-partial-raster'] } })
for (const viewport of viewports) {
  for (const language of ['en', 'fr'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const key = [viewport.width, language, colorScheme].join('-')
      test(`Document comparison ${key}`, async ({ scenario }) => {
        const page = await openSchool(scenario, language, viewport, colorScheme)
        await uploadStamp(page, scenario.staff)
        await page.waitForLoadState('networkidle')
        await compare(page, `school-stamp-${key}`)
        await inspectCertificate(page, scenario.staff)
        // History renders before the row menu has finished closing.
        await page.getByTestId('document-generate').waitFor({ state: 'detached' })
        await page.waitForLoadState('networkidle')
        await compare(page, `student-certificate-${key}`)
      })
    }
  }
}
