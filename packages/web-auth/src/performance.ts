type Step = 'sessionMs' | 'authorizationMs' | 'academicMs'
interface Sample {
  start: number
  route: string
  api: string
  release: string
  steps: Partial<Record<Step, number>>
}

let current: Sample | undefined
const screens = new Map([
  ['/', 'root'],
  ['/dashboard', 'dashboard'],
  ['/school/students', 'students'],
  ['/school/staff', 'staff'],
  ['/school/guardians', 'guardians'],
  ['/school/teachers', 'teachers'],
])

export function startNavigation(url: URL, api: string, release: string, initial = false) {
  const route = url.pathname === '/tenants'
    ? url.searchParams.get('tab') === 'invitations' ? 'invitations' : 'tenants'
    : /^\/classes\/[^/]+\/timetable\/?$/.test(url.pathname) ? 'timetable' : screens.get(url.pathname)
  if (current?.route === 'root' && route === 'dashboard')
    return
  current = undefined
  if (!route || !api || Math.random() >= 0.05 || !/^[0-9a-f]{7,20}$/.test(release))
    return
  const origin = new URL(api, location.origin)
  if (origin.protocol !== 'https:')
    return
  current = { start: initial ? 0 : performance.now(), route, release, api: origin.origin, steps: {} }
}

export function navigationStep(step: Step) {
  if (current)
    current.steps[step] ??= Math.round(performance.now() - current.start)
}

export function navigationReady() {
  const sample = current
  if (!sample)
    return
  requestAnimationFrame(() => {
    if (current !== sample)
      return
    current = undefined
    const { start, route, release, api, steps } = sample
    const requests = performance.getEntriesByType('resource')
      .filter(row => row.startTime >= start && row.name.startsWith(`${api}/`))
      .length
    const device = innerWidth < 768 ? 'mobile' : innerWidth < 1024 ? 'tablet' : 'desktop'
    const body = JSON.stringify({ route, release, device, ...steps, requests, durationMs: Math.round(performance.now() - start) })
    void fetch(`${api}/__performance`, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      body,
    }).catch(() => {})
  })
}
