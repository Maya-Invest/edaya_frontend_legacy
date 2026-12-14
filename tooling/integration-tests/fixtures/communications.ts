import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { expect } from './browser'

const title = 'Winter exhibition'
const content = 'The exhibition will open on Thursday at 10.'
const question = 'Can families visit the exhibition?'
const answer = 'Yes, families can visit on Thursday morning.'
function command(page: Page, name: string) {
  return page.waitForResponse(res =>
    res.url().endsWith(`/commands/${name}`) && res.request().method() === 'POST', { timeout: 6500 })
}

export async function publish(page: Page, staff: string) {
  const root = `${staff}/school/announcements`
  const form = page.getByTestId('form-modal')
  const submit = form.getByTestId('form-modal-submit')
  await page.goto(`${root}?modal=create`)
  await form.locator('input:not([type]), input[type="text"]').first().fill(title)
  await form.locator('textarea').fill(content)
  const [draft] = await Promise.all([command(page, 'create-announcement'), submit.click()])
  expect(draft.status()).toBe(200)
  expect(draft.request().postDataJSON()).toMatchObject({ title, content, priority: 'normal' })
  const { id: announcementId } = await draft.json()
  await expect(form).toBeHidden()
  checkpoint('announcement-created')
  await page.goto(`${root}/${announcementId}?modal=add-target`)
  const [target] = await Promise.all([command(page, 'add-target'), submit.click()])
  expect(target.status()).toBe(200)
  expect(target.request().postDataJSON()).toMatchObject({ announcementId, targetKind: 'school' })
  await expect(form).toBeHidden()
  checkpoint('announcement-targeted')
  await page.goto(`${root}/${announcementId}?modal=publish`)
  await expect(form).toContainText(title)
  const [published] = await Promise.all([command(page, 'publish-announcement'), submit.click()])
  expect(published.status()).toBe(200)
  expect(published.request().postDataJSON()).toEqual({ announcementId })
  await expect(form).toBeHidden()
  checkpoint('announcement-published')
  return announcementId as string
}

export async function respond(page: Page, staff: string) {
  const conversationId = 'conversation-exhibition'
  const [read] = await Promise.all([
    command(page, 'mark-conversation-read'),
    page.goto(`${staff}/school/messages/${conversationId}`),
  ])
  expect(read.status()).toBe(200)
  expect(read.request().postDataJSON()).toEqual({ conversationId, throughSequence: 1 })
  const thread = page.getByTestId('school-message-drawer')
  await expect(thread).toContainText(question)
  await thread.getByRole('button', { name: /^(Reply|Répondre)$/ }).click()
  await page.locator('#school-message-body').fill(answer)
  const [reply] = await Promise.all([command(page, 'reply-conversation'), page.getByTestId('form-modal-submit').click()])
  expect(reply.status()).toBe(200)
  expect(reply.request().postDataJSON()).toMatchObject({ conversationId, body: answer, expectedVersion: 1, requestId: expect.any(String) })
  await expect(page.getByTestId('form-modal')).toBeHidden()
  await page.reload()
  await expect(thread).toContainText(answer)
  checkpoint('conversation-reopened')
  await expect(thread).toContainText(question)
}

export async function readNotice(page: Page, staff: string, announcementId: string) {
  const deliveryId = 'delivery-exhibition'
  await page.goto(`${staff}/account/inbox`)
  const notice = page.getByText(title, { exact: true }).first()
  await expect(notice).toBeVisible()
  checkpoint('inbox-list')
  await notice.click()
  await expect(page).toHaveURL(url => url.pathname.endsWith(`/account/inbox/${deliveryId}`))
  checkpoint('inbox-opened')
  const mark = page.getByRole('button', { name: /^(Mark as read|Marquer comme lu)$/ })
  const [response] = await Promise.all([command(page, 'mark-delivery-read'), mark.click()])
  expect(response.status()).toBe(200)
  expect(response.request().postDataJSON()).toEqual({ deliveryId })
  expect(await response.json()).toMatchObject({ id: deliveryId, announcementId, status: 'read' })
  await expect(mark).toBeHidden()
  await page.reload()
  await expect(page.getByText(content, { exact: true }).first()).toBeVisible()
  checkpoint('notice-content')
  await expect(mark).toHaveCount(0)
  checkpoint('inbox-read')
}
