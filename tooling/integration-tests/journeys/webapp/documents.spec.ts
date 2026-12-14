import { owner, test } from '../../fixtures/browser'
import { downloadAndVoid, inspectCertificate, uploadStamp } from '../../fixtures/documents'

test.use({ seed: 'staff' })
test('W15 upload a stamp, issue and inspect a certificate, download and void it', async ({ scenario }) => {
  const page = await owner(scenario)
  await uploadStamp(page, scenario.staff)
  const pdf = await inspectCertificate(page, scenario.staff)
  await downloadAndVoid(page, pdf)
})
