const STORAGE_KEY = 'edaya:api-target'
const presets = [
  { id: 'staging', url: 'https://staging.api.edayaplus.com' },
  { id: 'rust', url: 'https://staging.api-rs.edayaplus.com' },
  { id: 'local', url: 'http://localhost:9999' },
] as const

interface Target { id: 'configured' | typeof presets[number]['id'], url: string }
type Preferences = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Resolve once per page. A preference can select a known API, never supply a URL. */
export function createApiTargets(configured: string, environment: string | undefined, dev: boolean, storage: () => Preferences) {
  const enabled = environment === 'staging' || environment === 'development' || (!environment && dev)
  const url = configured.trim().replace(/\/+$/, '')
  const available = presets.filter(item => item.id !== 'local' || dev || environment === 'development')
  const fallback: Target = available.find(item => item.url === url) ?? { id: 'configured', url }
  const options = enabled ? [fallback, ...available.filter(item => item.id !== fallback.id)] : []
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
  return { active, fallback, options, enabled, save }
}
