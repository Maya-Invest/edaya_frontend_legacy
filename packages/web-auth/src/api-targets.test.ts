import { describe, expect, it } from 'bun:test'
import { createApiTargets } from './api-targets'

const staging = 'https://staging.api.edayaplus.com'
const rust = 'https://staging.api-rs.edayaplus.com'

function preferences(initial: string | null = null) {
  let saved = initial
  return () => ({
    getItem: () => saved,
    setItem: (_key: string, value: string) => { saved = value },
    removeItem: () => { saved = null },
  })
}

describe('API selection', () => {
  it('pins the current page and switches identity and school origin on reload', () => {
    const storage = preferences()
    const load = () => createApiTargets(staging, 'staging', false, storage)
    const first = load()
    expect(first.options.map(item => item.url)).toEqual([staging, rust])
    expect(first.save('rust')).toBe(true)
    expect(first.active.url).toBe(staging)
    const next = load()
    expect(next.active.url).toBe(rust)
    expect(next.save(next.fallback.id)).toBe(true)
    expect(storage().getItem()).toBeNull()
    expect(load().active.url).toBe(staging)
  })

  it('preserves configured development URLs and deduplicates the Rust default', () => {
    const local = createApiTargets('http://localhost:8787/', '', true, preferences())
    expect(local.active.url).toBe('http://localhost:8787')
    expect(local.options.map(item => item.id)).toEqual(['configured', 'staging', 'rust', 'local'])
    const built = createApiTargets(rust, 'staging', false, preferences())
    expect(built.options.map(item => item.url)).toEqual([rust, staging])
  })

  it('ignores foreign origins, stale presets and blocked browser storage', () => {
    for (const value of ['local', 'https://untrusted.example', 'unknown']) {
      const api = createApiTargets(staging, 'staging', false, preferences(value))
      expect(api.active.url).toBe(staging)
      expect(api.save(value)).toBe(false)
    }
    const denied = createApiTargets(staging, 'staging', false, () => {
      throw new Error('denied')
    })
    expect(denied.active.url).toBe(staging)
    expect(denied.save('rust')).toBe(false)
  })

  it('never accesses storage on production or unconfigured release builds', () => {
    for (const [env, dev] of [['production', false], ['production', true], ['', false], [undefined, false]] as const) {
      let accessed = false
      const api = createApiTargets('https://api.edayaplus.com', env, dev, () => {
        accessed = true
        return preferences('rust')()
      })
      expect(api.enabled).toBe(false)
      expect(api.options).toEqual([])
      expect(api.active.url).toBe('https://api.edayaplus.com')
      expect(api.save('rust')).toBe(false)
      expect(accessed).toBe(false)
    }
  })
})

describe('invitation API selection', () => {
  const link = (path: string) => new URL(path, 'https://staging.app.edayaplus.com')

  it('selects the issuing API before the first request and keeps it for sign-in', () => {
    const storage = preferences()
    const open = (path: string) => createApiTargets(staging, 'staging', false, storage, link(path))
    const page = open('/invite/staff/abc?b=1')
    expect(page.active.url).toBe(rust)
    expect(open('/login').active.url).toBe(rust)
    expect(page.requiresReload(link('/account_linking/teacher/def?b=0'))).toBe(true)
    expect(page.requiresReload(link('/invite/teacher/def?b=1'))).toBe(false)
    expect(page.requiresReload(new URL('https://untrusted.test/invite/staff/abc?b=0'))).toBe(false)
    expect(open('/account_linking/guardian/abc?b=0').active.url).toBe(staging)
    expect(storage().getItem()).toBeNull()
    expect(open('/invite/school-creation/link?b=1#token=abc').active.url).toBe(rust)
    expect(open('/invite/school-ownership/link?b=0#token=xyz').active.url).toBe(staging)
  })

  it('ignores unrelated routes, malformed hints, and untagged links', () => {
    for (const path of ['/login?b=0', '/invite/teacher/t', '/invite/teacher/t?b=', '/invite/staff/t?b=2', '/invite/staff/t?b=0&b=1', '/invite/staff/t?b=https://example.test', '/invite/missing/t?b=0', '/invite/school-creation/link?b=0']) {
      const storage = preferences('rust')
      expect(createApiTargets(staging, 'staging', false, storage, link(path)).active.url).toBe(rust)
      expect(storage().getItem()).toBe('rust')
    }
  })

  it('can switch with blocked storage and respects a local fixture API', () => {
    const entry = link('/invite/teacher/t?b=1')
    const api = createApiTargets(staging, 'staging', false, () => {
      throw new Error('blocked')
    }, entry)
    expect(api.active.url).toBe(rust)
    const local = 'http://127.0.0.1:9876'
    expect(createApiTargets(local, 'staging', false, preferences(), entry).active.url).toBe(local)
  })

  it('keeps production invitation selection separate from the developer picker', () => {
    const storage = preferences('rust')
    const open = (path: string) => createApiTargets('https://api.edayaplus.com', 'production', false, storage, new URL(path, 'https://app.edayaplus.com'))
    expect(open('/login').active.url).toBe('https://api.edayaplus.com')
    const selected = open('/invite/guardian/t?b=1')
    expect(selected.active.url).toBe('https://api-rs.edayaplus.com')
    expect(selected.options).toEqual([])
    expect(open('/login').active.url).toBe(selected.active.url)
    expect(open('/invite/guardian/t?b=0').active.url).toBe('https://api.edayaplus.com')
  })
})
