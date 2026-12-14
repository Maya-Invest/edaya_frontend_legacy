import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'

const title = 'Family review'
const comment = 'Worked examples helped us practise at home.'
const theme = 'Families value practical examples.'

async function transition(page: Page, action: 'close' | 'publish' | 'archive') {
  const labels = { close: /^(Close|Clôturer)$/, publish: /^(Publish|Publier)$/, archive: /^(Archive|Archiver)$/ }
  const status = { close: /^(Closed|Clôturée)$/, publish: /^(Published|Publiée)$/, archive: /^(Archived|Archivée)$/ }
  if (action === 'publish') {
    await page.getByRole('button', { name: labels.publish }).click()
  }
  else {
    await page.getByRole('dialog').getByRole('button', { name: /^(More actions|Plus d’actions)$/ }).click()
    await page.locator('[data-popover-content]').getByRole('button', { name: labels[action] }).click()
  }
  const [response] = await Promise.all([
    page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith(`/commands/${action}-family-feedback-campaign`)),
    page.getByTestId('confirm-submit').click(),
  ])
  expect(response.status()).toBe(200)
  await expect(page.getByTestId('confirm-modal')).toBeHidden()
  await expect(page.getByText(status[action]).first()).toBeVisible()
}

export async function moderate(page: Page, staff: string) {
  await page.goto(`${staff}/school/family-feedback`)
  await page.getByText(title, { exact: true }).first().click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await transition(page, 'close')
  await page.locator('a[href*="/term-review/moderation"]').click()
  await expect(page.getByText(comment)).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: /^(More actions|Plus d’actions)$/ }).click()
  await page.locator('[data-popover-content]').getByRole('button', { name: /^(Edit theme draft|Modifier les thèmes)$/ }).click()
  const modal = page.getByTestId('form-modal')
  await modal.locator('textarea').fill(theme)
  // Saving refreshes the private comments after the draft itself becomes visible.
  const [refreshed] = await Promise.all([
    page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/queries/list-family-feedback-comments')),
    modal.getByTestId('form-modal-submit').click(),
  ])
  expect(refreshed.status()).toBe(200)
  await expect(modal).toBeHidden()
  await expect(page.getByText(theme)).toBeVisible()
  await expect(page.getByText(comment)).toBeVisible()
  checkpoint('feedback-moderated')
}

export async function publishReview(page: Page) {
  await page.locator('a[href*="/term-review/results"]').click()
  await expect(page.getByText('Clarity of explanations')).toBeVisible()
  await expect(page.getByText(theme)).toBeVisible()
  await expect(page.getByText(comment)).toHaveCount(0)
  await transition(page, 'publish')
  await page.reload()
  await expect(page.getByText(/^(Published|Publiée)$/).first()).toBeVisible()
  await expect(page.getByText(theme)).toBeVisible()
  checkpoint('feedback-published')
}

export async function archiveReview(page: Page) {
  await transition(page, 'archive')
  await page.reload()
  await expect(page.getByText(/^(Archived|Archivée)$/).first()).toBeVisible()
  await expect(page.getByText(theme)).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Publish|Publier)$/ })).toHaveCount(0)
}
