const STORAGE_KEY = 'edaya:api-target'
const PRODUCTION_INVITATION_KEY = 'edaya:production-invitation-backend'
const productionApis: readonly string[] = ['https://api.edayaplus.com', 'https://api-rs.edayaplus.com'] as const
const presets = [
  { id: 'staging', url: 'https://staging.api.edayaplus.com' },
  { id: 'rust', url: 'https://staging.api-rs.edayaplus.com' },
  { id: 'local', url: 'http://localhost:9999' },
] as const

interface Target { id: 'configured' | typeof presets[number]['id'], url: string }
type Preferences = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Only a single binary hint on a recognized invitation can select a preset. */
export function invitationBackend(url: URL) {
  const profile = /^\/(?:invite|account_linking)\/(?:staff|teacher|guardian)\/[^/]+\/?$/.test(url.pathname)
  const school = /^\/invite\/school-(?:creation|ownership)\/link\/?$/.test(url.pathname)
    && !!new URLSearchParams(url.hash.slice(1)).get('token')
  if (!profile && !school)
    return
  const values = url.searchParams.getAll('b')
  if (values.length === 1 && (values[0] === '0' || values[0] === '1'))
    return values[0]
}

/** Resolve once per page. A preference can select a known API, never supply a URL. */
export function createApiTargets(configured: string, environment: string | undefined, dev: boolean, storage: () => Preferences, entry?: URL) {
  const enabled = environment === 'staging' || environment === 'development' || (!environment && dev)
  const url = configured.trim().replace(/\/+$/, '')
  const available = presets.filter(item => item.id !== 'local' || dev || environment === 'development')
  const fallback: Target = available.find(item => item.url === url) ?? { id: 'configured', url }
  const options = enabled ? [fallback, ...available.filter(item => item.id !== fallback.id)] : []
  // WebAdmin does not supply an entry URL. Custom and local API builds stay pinned.
  const production = environment === 'production' && productionApis.includes(url)
  function invitationTarget(link: URL): Target | undefined {
    const hint = invitationBackend(link)
    if (!entry || link.origin !== entry.origin || !hint)
      return
    if (production)
      return { id: 'configured', url: productionApis[Number(hint)]! }
    if (enabled && (fallback.id === 'staging' || fallback.id === 'rust'))
      return options.find(item => item.id === (hint === '1' ? 'rust' : 'staging'))
  }

  let active = fallback
  if (enabled) {
    try {
      const saved = storage().getItem(STORAGE_KEY)
      active = options.find(item => item.id === saved) ?? fallback
    }
    catch {
      // A browser that blocks preferences can still use the configured API.
    }
  }

  function save(id: string) {
    if (!options.some(item => item.id === id))
      return false
    try {
      if (id === fallback.id)
        storage().removeItem(STORAGE_KEY)
      else
        storage().setItem(STORAGE_KEY, id)
      return true
    }
    catch {
      return false
    }
  }
  if (entry) {
    const target = invitationTarget(entry)
    if (production) {
      // Keep the chosen production host through reloads, independent of dev settings.
      active = target ?? fallback
      try {
        if (target) {
          storage().setItem(PRODUCTION_INVITATION_KEY, invitationBackend(entry)!)
        }
        else {
          const saved = storage().getItem(PRODUCTION_INVITATION_KEY)
          if (saved === '0' || saved === '1')
            active = { id: 'configured', url: productionApis[Number(saved)]! }
        }
      }
      catch {
        // Even when storage is blocked, use the invitation target on this page.
      }
    }
    else if (target) {
      active = target
      save(target.id)
    }
  }

  function requiresReload(link: URL) {
    const target = invitationTarget(link)
    return !!target && target.url !== active.url
  }
  return { active, fallback, options, enabled, save, requiresReload }
}
