import type { Transport } from '@maya-invest/edaya-api-client'
import type { components } from '@maya-invest/edaya-api-client/schema'
import { createAccessTokenManager, createAccountClient, createAccountTransport, createBearerFetch } from '@edaya/web-auth'
import { createAuthClient, createSchoolClient } from '@maya-invest/edaya-api-client'

/** The account cookie, bearer cache and invitation claims share one configured origin. */
export function createIdentityAPI(origin: string, send: (url: string, init?: RequestInit) => Promise<Response> = fetch) {
  const transport = createAccountTransport(origin, send)
  const account = createAuthClient(transport)
  const tokens = createAccessTokenManager(resource => account.accessToken({ resource }))
  return {
    ...createAccountClient(transport, tokens.clear),
    transport,
    tokens,
    session: () => account.getSession({}),
    signOut: () => account.signOut({}),
    authorized: (resource: string) => createBearerFetch(tokens, resource, send),
  }
}

export function createInvitationAdapter(transport: Transport) {
  const { verifyInvitationClaim, completeInvitationClaim } = createSchoolClient<components['schemas']>(transport).public
  return { verifyInvitationClaim, completeInvitationClaim }
}

export { ApiError, createSchoolClient } from '@maya-invest/edaya-api-client'
