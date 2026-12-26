import type { Page } from 'playwright/test'
import { checkpoint } from '../coverage/checkpoint'
import { offerGeometry } from './academics'
import { expect } from './browser'

export async function planLesson(page: Page, staff: string) {
  const classId = '00000000-0000-4000-8000-000000000020'
  const workspace = `${staff}/classes/${classId}`
  await offerGeometry(page, workspace)
  const command = (name: string) => page.waitForResponse(res =>
    res.url().endsWith(`/commands/${name}`) && res.request().method() === 'POST', { timeout: 6500 })
  await page.goto(`${workspace}/timetable`)
  await page.getByRole('button', { name: /^(More actions|Plus d’actions)$/ }).click()
  await page.getByRole('menuitem', { name: /^(Add session|Ajouter une séance)$/ }).click()
  const form = page.getByTestId('form-modal')
  const next = form.getByTestId('form-modal-submit')
  await next.click()
  await expect(page).toHaveURL(url => url.searchParams.get('modalStep') === 'context')
  const title = 'Constructions with a compass'
  await form.locator('input:not([type]), input[type="text"]').first().fill(title)
  await next.click()
  await expect(form.locator('input[type="time"]').first()).toHaveValue('08:00')
  await expect(page).toHaveURL(url => url.searchParams.get('modalStep') === 'schedule')
  const keep = page.getByRole('button', { name: /^(Keep editing|Continuer la modification)$/ })
  await expect(keep).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(keep).toBeVisible()
  await keep.click()
  await expect(keep).toHaveCount(0)
  await expect(next).toBeEnabled()
  await page.waitForLoadState('networkidle')
  const [scheduled, created] = await Promise.all([command('create-schedule'), command('materialize-schedule'), next.click()])
  expect(scheduled.status()).toBe(200)
  const schedule = scheduled.request().postDataJSON()
  expect(schedule).toMatchObject({ title, classGroupId: classId, classSubjectId: 'geometry-6', isRecurring: false, specificDate: '2026-12-07', startTime: '08:00', endTime: '09:00' })
  expect(created.status()).toBe(200)
  expect(created.request().postDataJSON()).toEqual({ scheduleId: schedule.id })
  const [{ id }] = await created.json()
  await expect(page).toHaveURL(url => decodeURIComponent(url.pathname).includes(`/timetable/${id}/`))
  await page.locator('a[href*="/logbook"]').first().click()
  const edit = page.getByTestId('session-logbook-edit')
  await edit.first().click()
  await expect(next).toBeEnabled()
  checkpoint('lesson-scheduled')
  return { id, command, form, next, edit }
}

export async function saveTeachingLog(page: Page, lesson: Awaited<ReturnType<typeof planLesson>>) {
  const { id, command, form, next } = lesson
  const note = 'Drew a perpendicular bisector and checked equal distances.'
  await form.locator('textarea').first().fill(note)
  const [saved] = await Promise.all([command('save-teacher-logbook'), next.click()])
  expect(saved.status()).toBe(200)
  expect(saved.request().postDataJSON()).toMatchObject({ expectedVersion: 0, proposal: { workflow: 'logbook', formatVersion: 2, targetId: id, sessionNote: note, progress: [] } })
  await expect(form).toBeHidden()
  // The form can unmount before SvelteKit finishes updating the drawer URL.
  const savedTab = (url: URL) => decodeURIComponent(url.pathname).includes(`/timetable/${id}/logbook`) && !url.searchParams.has('modal')
  await expect(page).toHaveURL(savedTab)
  await expect(page.getByText(note, { exact: true })).toBeVisible()
  await page.reload()
  await expect(page).toHaveURL(savedTab)
  await expect(page.getByText(note, { exact: true })).toBeVisible()
  checkpoint('log-saved')
  return note
}
