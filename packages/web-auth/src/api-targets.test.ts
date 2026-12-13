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
