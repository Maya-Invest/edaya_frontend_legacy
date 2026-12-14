import { checkpoint } from '../../coverage/checkpoint'
import { expect, owner, test } from '../../fixtures/browser'
import { registerGuardian } from '../../fixtures/guardian'
import { registerStudent } from '../../fixtures/student'

test.use({ seed: 'staff' })
test('W05 create a guardian, associate a student and send an account invitation', async ({ scenario }) => {
  const page = await owner(scenario)
  const { id } = await registerStudent(page, `${scenario.staff}/school/students`)
  const form = page.getByTestId('form-modal')
  const { guardianId, email, account } = await registerGuardian(page, `${scenario.staff}/school/guardians`)
  await expect(account.getByRole('button', { name: 'Send invitation' })).toBeVisible()
  await page.goto(`${scenario.staff}/school/students/${id}/profile`)
  await page.getByRole('button', { name: 'Link guardian', exact: true }).click()
  await page.getByTestId('person-picker-trigger').click()
  await page.getByRole('option', { name: /Mariam Diop/ }).click()
  await form.getByLabel('Relationship and rights', { exact: true }).click()
  await page.getByRole('option', { name: 'Mother', exact: true }).click()
  await form.getByTestId('form-modal-submit').click()
  await expect(form).toBeHidden()
  await expect(page).toHaveURL(url => url.pathname.endsWith(`/${id}/profile`) && !url.searchParams.has('modal'))
  const card = page.getByRole('group', { name: 'Mariam Diop', exact: true })
  await expect(card.getByTestId('guardian-relationship-badge')).toContainText('Mother')
  await page.reload()
  await expect(card.getByTestId('guardian-relationship-badge')).toContainText('Mother')
  await card.getByRole('button', { name: 'Mariam Diop', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/school/guardians/${guardianId}`))
  await account.getByRole('button', { name: 'Send invitation' }).click()
  await expect(form.locator('#invitation-address')).toHaveValue(email)
  const [sent] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/send-account-invitation') && res.request().method() === 'POST', { timeout: 6500 }),
    form.getByTestId('form-modal-submit').click(),
  ])
  expect(sent.status()).toBe(200)
  expect(sent.request().postDataJSON()).toMatchObject({ kind: 'guardian', targetId: guardianId, contactValue: email })
  await expect(form).toBeHidden()
  await expect(page).toHaveURL(url => url.pathname.includes(`/school/guardians/${guardianId}`) && !url.searchParams.has('modal'))
  const [restored] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/account-invitations/list') && res.request().method() === 'POST'
      && res.request().postDataJSON().targetId === guardianId, { timeout: 6500 }),
    page.reload(),
  ])
  expect(await restored.json()).toMatchObject([{ targetId: guardianId, kind: 'guardian', status: 'pending' }])
  await expect(account.getByRole('button', { name: 'Revoke', exact: true })).toBeVisible()
  expect((await scenario.inspect()).calls.filter(operation => operation.endsWith('/send-account-invitation'))).toHaveLength(1)
  checkpoint('guardian-invited')
})
