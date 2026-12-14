import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'

const periodId = '00000000-0000-4000-8000-000000000005'
const modal = (page: Page) => page.getByTestId('form-modal')

export async function reviewPeriod(page: Page, staff: string) {
  const url = `${staff}/configuration/academic`
  await page.goto(url)
  await expect(page.locator(`[data-academic-menu="${periodId}"]`)).toBeVisible()
  await page.goto(`${url}?modal=edit-period&modalTarget=${periodId}`)
  const form = modal(page)
  await form.locator('input[name="name"]').fill('Autumn term')
  const end = form.locator('input[name="endDate"]')
  await end.fill('2027-01-08')
  await page.getByTestId('form-modal-submit').click()
  await expect(form.getByRole('alert')).toBeVisible()
  await end.fill('2026-12-19')
  await expect(form.getByRole('alert')).toHaveCount(0)
}

export async function savePeriod(page: Page) {
  await page.getByTestId('form-modal-submit').click()
  await expect(modal(page)).toBeHidden()
  await expect(page).toHaveURL(current => !current.searchParams.has('modal'))
  await page.reload()
  await expect(page.locator('main').getByText('Autumn term', { exact: true })).toBeVisible()
}

export async function configureScale(page: Page, staff: string) {
  const url = `${staff}/configuration/grade-scales`
  await page.goto(`${url}?modal=create`)
  const name = modal(page).locator('input').first()
  await name.fill('Language assessment')
  const [created] = await Promise.all([
    page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/commands/configure-grade-scale')),
    page.getByTestId('form-modal-submit').click(),
  ])
  expect(created.status()).toBe(200)
  const { id } = await created.json() as { id: string }
  await expect(modal(page)).toBeHidden()
  await expect(page).toHaveURL(url)
  await page.reload()
  await expect(page.locator('main').getByText('Language assessment', { exact: true }).first()).toBeVisible()
  checkpoint('scale-created')
  await page.goto(`${url}?modal=edit&modalTarget=${id}`)
  await name.fill('Language proficiency')
  await page.getByTestId('form-modal-submit').click()
  await expect(modal(page)).toBeHidden()
  await expect(page).toHaveURL(url)
  await page.reload()
  await expect(page.locator('main').getByText('Language proficiency', { exact: true }).first()).toBeVisible()
  checkpoint('scale-updated')
  return id
}

export async function deleteScale(page: Page, staff: string, id: string) {
  await page.goto(`${staff}/configuration/grade-scales?modal=delete&modalTarget=${id}`)
  const dialog = page.getByRole('dialog')
  const [deleted] = await Promise.all([
    page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/commands/configure-grade-scale')),
    dialog.getByRole('button', { name: 'Confirm', exact: true }).click(),
  ])
  expect(deleted.status()).toBe(200)
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(current => !current.searchParams.has('modal'))
  await page.reload()
  await expect(page.locator('main').getByText('No items to display for this view.', { exact: true }).first()).toBeVisible()
  await expect(page.locator('main').getByText('Language proficiency', { exact: true })).toHaveCount(0)
  checkpoint('grading-scale-deleted')
}
