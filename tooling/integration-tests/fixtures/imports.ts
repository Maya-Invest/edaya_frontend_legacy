import type { Locator, Page } from 'playwright/test'
import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'

async function csv(page: Page, button: Locator, name: string) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button.click(),
  ])
  expect(download.suggestedFilename()).toBe(name)
  return readFile(await download.path(), 'utf8')
}

export async function reviewImport(page: Page, staff: string) {
  await page.goto(`${staff}/configuration/tools`)
  await page.getByTestId('import-action').click()
  await page.getByTestId('import-type-students').click()
  await expect(page.getByTestId('import-file-input')).toBeVisible()
  const template = await csv(page, page.getByRole('button', { name: /CSV template|Modèle CSV/ }), 'students-v2.csv')
  expect(template).toBe('first_name,last_name,identifier,class_name,enrollment_effective_date\n')
  checkpoint('import-template')
  const buffer = Buffer.from(`${template}Aya,Touré,IMP-001,6ème 1,2026-09-01\n`)
  await page.getByTestId('import-file-input').setInputFiles({ name: 'students.csv', mimeType: 'text/csv', buffer })
  const [uploaded] = await Promise.all([
    page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/imports/submit')),
    page.getByTestId('import-upload').click(),
  ])
  expect(uploaded.status()).toBe(200)
  const progress = page.getByTestId('import-progress')
  await expect(progress).toHaveAttribute('data-state', 'validated')
  // Validation updates the panel before navigation commits the resumable batch URL.
  const { batchId } = uploaded.request().postDataJSON()
  await expect(page).toHaveURL(url =>
    url.searchParams.get('taskTarget') === batchId && url.searchParams.get('taskStep') === 'preview',
  )
  await page.reload()
  await expect(progress).toHaveAttribute('data-state', 'validated')
  await expect(progress).toHaveAttribute('data-blocked', '0')
  checkpoint('import-validated')
}

export async function executeImport(page: Page) {
  await page.getByTestId('import-continue').click()
  await page.getByTestId('import-confirm').click()
  const progress = page.getByTestId('import-progress')
  await expect(progress).toHaveAttribute('data-state', 'running')
  // Wait for the confirmation read to schedule polling before advancing the clock.
  await expect(progress.getByRole('button', { name: /^(Refresh|Actualiser)$/ })).toBeEnabled()
  const [poll] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/imports/status') && res.request().method() === 'POST'),
    page.clock.fastForward(3000),
  ])
  expect(poll.status()).toBe(200)
  await expect(progress).toHaveAttribute('data-state', 'completed', { timeout: 10000 })
  await page.reload()
  await expect(progress).toHaveAttribute('data-state', 'completed')
  await expect(progress).toHaveAttribute('data-created', '1')
  checkpoint('import-executed')
}

export async function inspectImport(page: Page, staff: string) {
  await page.getByRole('button', { name: /Download report|Télécharger le bilan/ }).click()
  const report = page.getByTestId('import-dialog').getByRole('button', { name: 'CSV', exact: true })
  expect(await csv(page, report, 'corrections-students.csv')).toContain('IMP-001,created')
  checkpoint('import-report')
  await page.goto(`${staff}/school/students?q=IMP-001`)
  await page.reload()
  const student = page.locator('[data-entity-id]').filter({ hasText: 'Touré' }).filter({ visible: true })
  await expect(student).toHaveCount(1)
  await expect(student).toContainText('Aya')
  await expect(student).toContainText('6th 1')
  checkpoint('import-completed')
}
