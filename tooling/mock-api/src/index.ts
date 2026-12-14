import type { Scenario } from './scenario'
import { createContract } from './contract'

export { createContract } from './contract'
export { createScenario } from './scenario'
export type { Scenario } from './scenario'

export function startMockApi(port = 0) {
  const registry = new Map<string, Scenario>()
  const contract = createContract()
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port,
    async fetch(request) {
      const origin = request.headers.get('origin') ?? ''
      const state = registry.get(origin)
      if (!state)
        return new Response(null, { status: 403 })
      const url = new URL(request.url)
      const headers = new Headers({
        'access-control-allow-origin': origin,
        'access-control-allow-credentials': 'true',
        'access-control-allow-headers': 'content-type, authorization, x-actor-kind, x-actor-id, x-school-id, x-academic-year-id, x-request-id, if-none-match',
        'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
        'cache-control': 'no-store',
        'vary': 'Origin',
      })
      if (request.method === 'OPTIONS')
        return new Response(null, { headers, status: 204 })
      const key = `${request.method} ${url.pathname}`
      state.calls.push(key)
      try {
        const binary = request.method === 'PUT' && url.pathname.startsWith('/core/files/memory/')
        const raw = binary ? '' : await request.text()
        const input = raw ? JSON.parse(raw) : undefined
        // The health probe and local OTP capture have no generated operations.
        const check = ['GET /reference', 'GET /auth/edaya/testing/capabilities', 'POST /auth/edaya/testing/otp'].includes(key)
          ? undefined
          : contract(request.method, url, input)
        const fault = state.faults.get(key)
        state.faults.delete(key)
        if (fault?.delay)
          await Bun.sleep(fault.delay)
        const result = fault?.status
          ? { status: fault.status, body: { code: 'injected_failure', message: 'Injected failure' } }
          : state.handle(url.pathname, binary ? { bytes: await request.arrayBuffer() } : input ?? Object.fromEntries(url.searchParams), request.headers, request.method, url.origin)
        check?.(result.status, result.body)
        if (result.cookie)
          headers.set('set-cookie', result.cookie)
        if (result.status === 204 || result.status === 304)
          return new Response(null, { status: result.status, headers })
        if (result.body instanceof ArrayBuffer) {
          headers.set('Content-Type', result.mime ?? 'application/octet-stream')
          return new Response(result.body, { status: result.status, headers })
        }
        return Response.json(result.body, { status: result.status, headers })
      }
      catch (error) {
        state.issues.push(error instanceof Error ? error.message : 'Request failed')
        return Response.json({ code: 'mock_contract_failure' }, { status: 500, headers })
      }
    },
  })
  return {
    url: server.url.origin,
    register(origin: string, scenario: Scenario) {
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || registry.has(origin))
        throw new Error('Invalid or duplicate loopback origin')
      registry.set(origin, scenario)
      return () => registry.delete(origin)
    },
    close: () => server.stop(true),
  }
}
