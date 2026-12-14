import { expect, test } from 'bun:test'
import { createIdentityAPI, createInvitationAdapter } from './index'

test('claim verification and completion stay on the cookie transport', async () => {
  const calls: [string, RequestInit | undefined][] = []
  const identity = createIdentityAPI('http://localhost:9999', async (url, init) => {
    calls.push([String(url), init])
    return Response.json({})
  })
  const claims = createInvitationAdapter(identity.transport)
  await claims.verifyInvitationClaim({ token: 'synthetic-token' })
  await claims.completeInvitationClaim({ claim: 'claim', requestId: 'id' })
  expect(calls.map(([url, init]) => [url, init?.credentials, init?.method, init?.body])).toEqual([
    ['http://localhost:9999/public/invitation-claims/verify', 'include', 'POST', '{"token":"synthetic-token"}'],
    ['http://localhost:9999/public/invitation-claims/complete', 'include', 'POST', '{"claim":"claim","requestId":"id"}'],
  ])
})
