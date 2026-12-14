import { createContract } from '@edaya/mock-api'
import { createIdentityAPI, createInvitationAdapter } from '@edaya/web-api'
import { testClock } from '@edaya/web-testing'
import { expect, test } from 'bun:test'

const contract = createContract()
const origin = 'http://127.0.0.1:9999'
test('prepared OpenAPI rejects unknown routes, missing fields, unexpected responses and invalid result shapes', () => {
  const url = new URL('/public/invitation-claims/complete', origin)
  expect(() => contract('GET', url, {})).toThrow('Unexpected operation')
  expect(() => contract('POST', url, { requestId: 'bad' })).toThrow('request')
  const validate = contract('POST', url, { claim: 'synthetic-claim', requestId: testClock().id() })
  expect(() => validate(200, {})).toThrow('response')
  expect(() => validate(299, {})).toThrow('unexpected status')
})

test('production cookie adapter validates the real claim request and response against the prepared document', async () => {
  const outcome = { state: 'accepted', kind: 'school-creation', creationInvitationId: testClock().id() } as const
  const identity = createIdentityAPI(origin, async (url, init) => {
    const check = contract(init!.method!, new URL(url), JSON.parse(String(init!.body)))
    expect(init!.credentials).toBe('include')
    expect(new Headers(init!.headers).has('authorization')).toBe(false)
    check(200, outcome)
    return Response.json(outcome)
  })
  const api = createInvitationAdapter(identity.transport)
  expect(await api.completeInvitationClaim({ claim: 'synthetic-claim', requestId: testClock().id() })).toEqual(outcome)
})
