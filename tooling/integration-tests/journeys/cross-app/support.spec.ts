import { checkpoint } from '../../coverage/checkpoint'
import { expect, operator, owner as signIn, test } from '../../fixtures/browser'

test.use({ seed: 'staff' })
test('X04 support request, owner consent, limited read and revocation', async ({ scenario }) => {
  const admin = await operator(scenario)
  const owner = await signIn(scenario)
  const subject = 'Owner consent browser case'
  const saveOwner = async (path: string) => {
    const response = owner.waitForResponse(r => r.url().endsWith(path) && r.request().method() === 'POST')
    await owner.getByRole('dialog').getByRole('button', { name: /save|enregistrer/i }).click()
    const result = await response
    expect(result.ok()).toBe(true)
    await owner.getByRole('dialog').waitFor({ state: 'hidden' })
    return result.json()
  }
  await owner.getByTestId('user-menu').click()
  await owner.getByTestId('user-menu-support').click()
  await expect(owner).toHaveURL(url => url.pathname === '/support' && url.searchParams.has('schoolId'))
  await owner.getByRole('button', { name: /Open support case|Ouvrir un dossier d’assistance/i }).click()
  await owner.getByLabel(/^(Subject|Objet)$/).fill(subject)
  await owner.getByLabel('Description', { exact: true }).fill('Verify consent and minimal support during suspension')
  await saveOwner('/core/school-administration/support/create')
  await admin.getByRole('link', { name: 'Support', exact: true }).click()
  const row = admin.getByRole('row').filter({ hasText: subject })
  await row.getByRole('button', { name: 'Request access', exact: true }).click()
  await admin.getByLabel('School summary', { exact: true }).check()
  await admin.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click()
  await admin.getByRole('dialog').waitFor({ state: 'hidden' })
  await owner.reload()
  await owner.getByRole('button', { name: /Review and approve|Vérifier et approuver/ }).click()
  await saveOwner('/core/school-administration/support/decide-access')
  await admin.getByRole('link', { name: 'Temporary access', exact: true }).click()
  await admin.getByRole('button', { name: 'School summary', exact: true }).click()
  await admin.getByRole('dialog').getByText('Invited browser school', { exact: true }).waitFor()
  await admin.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
  await owner.getByRole('button', { name: /^(Revoke|Révoquer)$/ }).click()
  await saveOwner('/core/school-administration/support/decide-access')
  await admin.reload()
  await admin.getByRole('cell', { name: 'Revoked', exact: false }).waitFor()
  await expect(admin.getByRole('button', { name: 'School summary', exact: true })).toHaveCount(0)
  checkpoint('support-revoked')
})
