import { owner, test } from '../../fixtures/browser'
import { executeImport, inspectImport, reviewImport } from '../../fixtures/imports'

test.use({ seed: 'staff' })
test('W16 validate a student CSV, resume and confirm the import, check the report and directory', async ({ scenario }) => {
  const page = await owner(scenario)
  await reviewImport(page, scenario.staff)
  await executeImport(page)
  await inspectImport(page, scenario.staff)
})
