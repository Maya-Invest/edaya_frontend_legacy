import type { Download, Page } from 'playwright/test'
import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'
import { registerStudent } from './student'

const stamp = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const certificate = '[data-document-type="schooling-certificate.v1"]'

export async function uploadStamp(page: Page, staff: string) {
  await page.goto(`${staff}/configuration/school?modal=assets`)
  const slot = page.getByTestId('form-modal').locator('[data-purpose="school.stamp"]')
  const [completed] = await Promise.all([
    page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/commands/complete-school-issuance-asset-upload'), { timeout: 8000 }),
    slot.locator('input[type=file]').setInputFiles({ name: 'stamp.png', mimeType: 'image/png', buffer: stamp }),
  ])
  expect(completed.status()).toBe(200)
  await expect(slot.locator('img')).toBeVisible()
  await page.reload()
  await expect(slot.locator('img')).toHaveJSProperty('naturalWidth', 1)
}

async function pdf(download: Download) {
  expect(download.suggestedFilename()).toBe('SC-001.pdf')
  const path = await download.path()
  if (!path)
    throw new Error('Certificate download failed')
  const bytes = await readFile(path)
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  expect(bytes.toString()).toContain('SC-001')
  return bytes
}

export async function inspectCertificate(page: Page, staff: string) {
  const directory = `${staff}/school/students`
  const { id } = await registerStudent(page, directory)
  await page.goto(`${directory}/${id}/documents`)
  const card = page.locator(certificate)
  await card.getByRole('button').click()
  await page.getByTestId('document-generate').click()
  const [issued, download] = await Promise.all([
    page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/commands/request-document-issuance'), { timeout: 8000 }),
    page.waitForEvent('download', { timeout: 8000 }),
    page.getByTestId('form-modal-submit').click(),
  ])
  expect(issued.status()).toBe(200)
  expect(issued.request().postDataJSON()).toMatchObject({ templateKey: 'schooling-certificate.v1', studentId: id })
  const bytes = await pdf(download)
  await page.reload()
  await card.getByRole('button').click()
  await page.getByRole('menuitem', { name: /^(View history|Voir l’historique)$/ }).click()
  const copy = card.locator('[data-issuance-id="school-certificate"]')
  await expect(copy).toContainText('SC-001')
  checkpoint('certificate-history')
  return bytes
}

export async function downloadAndVoid(page: Page, expected: Buffer) {
  const card = page.locator(certificate)
  const menu = card.locator('[data-issuance-id="school-certificate"]').getByRole('button')
  await menu.click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('document-download-school-certificate').click()])
  expect(await pdf(download)).toEqual(expected)
  checkpoint('certificate-downloaded')
  await menu.click()
  await page.getByTestId('document-void').click()
  const form = page.getByTestId('form-modal')
  await form.locator('textarea').fill('Replacement requested')
  await form.getByTestId('form-modal-submit').click()
  await expect(form).toBeHidden()
  await page.reload()
  await expect(card).toContainText(/Voided|Annulé/)
  await card.getByRole('button').click()
  await expect(page.getByTestId('document-generate')).toBeVisible()
  await expect(page.getByTestId('document-download-school-certificate')).toHaveCount(0)
  checkpoint('certificate-voided')
}
