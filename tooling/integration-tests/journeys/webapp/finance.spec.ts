import { owner, test } from '../../fixtures/browser'
import { collect, invoice } from '../../fixtures/payment'

test.use({ seed: 'staff' })
test('W12 create a fee, bill one student, record payment and reconcile the account and charge', async ({ scenario }) => {
  const page = await owner(scenario)
  await collect(page, await invoice(page, scenario.staff))
})
