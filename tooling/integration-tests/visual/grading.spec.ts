import { createQuiz } from '../fixtures/academics'
import { expect, test } from '../fixtures/browser'
import { compare, viewports } from './compare'
import { schoolWithStudent } from './school'

test.use({ seed: 'staff', launchOptions: { args: ['--disable-gpu-rasterization', '--disable-partial-raster'] } })
for (const viewport of viewports) {
  for (const language of ['en', 'fr'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const key = [viewport.width, language, colorScheme].join('-')
      test(`Grading comparison ${key}`, async ({ scenario }) => {
        const { page, classId } = await schoolWithStudent(scenario, language, viewport, colorScheme)
        const workspace = `${scenario.staff}/classes/${classId}`
        const id = await createQuiz(page, workspace, classId)
        await page.goto(`${workspace}/evaluations/${id}/grading?task=grade-entry&taskTarget=${id}&taskPanel=entry`)
        const score = page.locator('input[data-grade-input]')
        await score.fill('16')
        const save = page.getByRole('button', { name: /^(Save changed marks|Enregistrer les notes modifiées) / })
        await expect(save).toBeEnabled()
        await page.waitForLoadState('networkidle')
        await compare(page, `grade-entry-${key}`)
        await save.click()
        await page.getByRole('button', { name: /^(Submit marks|Soumettre les notes)$/ }).click()
        await expect(score).toHaveCount(0)
        await page.goto(`${workspace}/report-cards`)
        const actions = page.getByRole('button', { name: /^(Row actions|Actions de ligne) · Noa Diop$/ })
        await actions.click()
        await page.getByRole('menuitem', { name: /^(Generate|Générer)$/ }).click()
        const row = page.getByRole('row').filter({ hasText: 'Noa Diop' })
        await expect(row).toContainText(/Generated|Généré/)
        await actions.click()
        await page.getByRole('menuitem', { name: /^(Publish|Publier)$/ }).click()
        await expect(row).toContainText(/Published|Publié/)
        await page.reload()
        await expect(row).toContainText(/Published|Publié/)
        await page.waitForLoadState('networkidle')
        await compare(page, `report-published-${key}`)
      })
    }
  }
}
