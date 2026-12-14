import process from 'node:process'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { verifyLargeDirectory } from './performance-directory'
import { rustPerformanceSession } from './rust-performance-session'

const port = Number(process.env.EDAYA_PERF_PORT ?? 19871)
const base = 'http://127.0.0.1:' + port
const api = 'http://127.0.0.1:' + (port + 1)
const rust = process.argv.includes('--rust')
const root = resolve(process.env.EDAYA_PERF_BUILD ?? resolve(import.meta.dir, '../build'))
const workflows: Record<string, { marker: string, text?: string }> = {
  '/school/students': { marker: 'a[href="/school/students"] span.tabular-nums', text: '[1-9]' },
  '/school/students/ci-s1': { marker: '[data-testid=student-profile]' },
  '/school/staff/ci-st3?q=nonexistent': { marker: '.ui-drawer', text: 'Assi' },
  '/school/guardians/ci-g1?q=nonexistent': { marker: '.ui-drawer', text: 'Mariam' },
  '/classes/ci-6b/attendance': { marker: 'button[data-attendance-id]' },
}
const workspaces = !!process.env.EDAYA_PERF_WORKSPACES
const standardRoutes = ['/dashboard', '/', '/school/guardians', '/school/students', '/school/staff', '/school/teachers', '/classes/ci-6a/timetable']
const append = process.env.EDAYA_PERF_WORKSPACES === 'append'
const routes = append ? [...standardRoutes, ...Object.keys(workflows).filter(route => !standardRoutes.includes(route))]
  : workspaces ? Object.keys(workflows) : standardRoutes
const alternate = process.env.EDAYA_PERF_ALTERNATE_SQL === '1'
const samples = Number(process.env.EDAYA_PERF_RUNS ?? 10)
if (!Number.isInteger(samples) || samples < 1)
  throw new Error('EDAYA_PERF_RUNS must be a positive integer')
// Share 2 Mbit/s across simultaneous gzip responses. CDP throttling can
// stall module imports indefinitely on loopback with many parallel chunks.
let constrained = false
let nextChunk = 0
function download(bytes: ReturnType<typeof gzipSync>) {
  if (!constrained)
    return bytes
  let offset = 0
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = bytes.subarray(offset, offset + 2000)
      offset += chunk.byteLength
      nextChunk = Math.max(performance.now(), nextChunk) + chunk.byteLength / 250
      await Bun.sleep(Math.max(0, Math.ceil(nextChunk - performance.now())))
      controller.enqueue(chunk)
      if (offset === bytes.byteLength)
        controller.close()
    },
  })
}
const assets = new Map<string, () => Response>()
const server = Bun.serve({
  hostname: '127.0.0.1',
  port,
  idleTimeout: 90,
  async fetch(request) {
    const pathname = new URL(request.url).pathname
    const path = resolve(root, `.${pathname}`)
    if (path !== root && !path.startsWith(`${root}/`))
      return new Response(null, { status: 404 })
    const file = Bun.file(path)
    const asset = pathname.includes('.') && await file.exists() ? file : Bun.file(`${root}/200.html`)
    const key = asset.name!
    if (!assets.has(key)) {
      const immutable = pathname.startsWith('/_app/immutable/') || pathname.startsWith('/fonts/')
      const bytes = gzipSync(await asset.arrayBuffer())
      assets.set(key, () => new Response(download(bytes), { headers: {
        'content-type': asset.type,
        'content-encoding': 'gzip',
        'cache-control': immutable ? 'public,max-age=31536000,immutable' : 'no-store',
      } }))
    }
    return assets.get(key)!()
  },
})
const browser = await chromium.launch()
const rows: Record<string, string | number>[] = []
const out = process.env.EDAYA_PERF_OUT ?? resolve(root, '../.cache/performance.json')
try {
  const cookies = rust ? await rustPerformanceSession(base, api) : undefined
  for (const profile of (process.env.EDAYA_PERF_PROFILES ?? 'delay,local,bandwidth').split(',')) {
    constrained = profile === 'bandwidth'
    for (const route of routes) {
      if (process.env.EDAYA_PERF_ROUTES && !process.env.EDAYA_PERF_ROUTES.split(',').includes(route))
        continue
      if (profile === 'bandwidth' && route !== '/dashboard')
        continue
      const workflow = workspaces && !(append && standardRoutes.includes(route)) ? workflows[route] : undefined
      const marker = workflow ? workflow.marker : route.startsWith('/school/') ? 'tr[data-entity-id]' : route.includes('timetable') ? '#planning-week-picker' : '#school-health-title'
      for (let i = 0; i < samples * (alternate ? 2 : 1); i++) {
        const variant = i % 4 === 0 || i % 4 === 3 ? 'baseline' : 'candidate'
        if (alternate) {
          const selected = await fetch(`${api}/__variant`, { method: 'POST', body: variant })
          if (!selected.ok)
            throw new Error('SQL comparison requires a paired API fixture')
        }
        if (!rust)
          await fetch(`${api}/__perf`, { method: 'POST', body: profile === 'delay' ? '100' : '0' })
        const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'fr-FR' })
        if (cookies)
          await context.addCookies(cookies)
        await context.addInitScript(() => sessionStorage.setItem('edaya:auth-gate', '1'))
        const page = await context.newPage()
        page.on('response', (res) => {
          if (res.status() >= 400)
            console.warn(res.status(), new URL(res.url()).pathname)
        })
        page.on('pageerror', error => console.error(error.message))
        const session = await context.newCDPSession(page)
        await session.send('Network.enable')
        if (profile === 'bandwidth')
          nextChunk = 0
        const failed = new Set<string>()
        page.on('response', (response) => {
          if (response.status() >= 400 && response.url().startsWith(api + '/core/queries/'))
            failed.add(new URL(response.url()).pathname)
        })
        const calls: string[] = []
        let options = 0
        let responseBytes = 0
        const apiRequests = new Set<string>()
        session.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
          if (apiRequests.delete(requestId))
            responseBytes += encodedDataLength
        })
        session.on('Network.requestWillBeSent', ({ request, requestId }) => {
          if (request.url.startsWith(`${api}/`)) {
            if (request.method === 'OPTIONS')
              options++
            else {
              apiRequests.add(requestId)
              calls.push(new URL(request.url).pathname)
            }
          }
        })
        for (const state of ['cold', 'warm']) {
          calls.length = options = responseBytes = 0
          apiRequests.clear()
          if (state === 'cold') {
            await page.addInitScript(({ selector, expected }) => {
              performance.setResourceTimingBufferSize(2000)
              const stability = new PerformanceObserver((list) => {
                for (const entry of list.getEntries() as (PerformanceEntry & { hadRecentInput: boolean, value: number })[]) {
                  if (!entry.hadRecentInput)
                    performance.mark('edaya:shift', { detail: entry.value })
                }
              })
              stability.observe({ type: 'layout-shift', buffered: true })
              const observer = new MutationObserver(() => {
                const element = document.querySelector(selector)
                if (!element || (expected && !new RegExp(expected).test(element.textContent ?? '')))
                  return
                const key = element.getAttribute('data-entity-id') ?? selector
                if (performance.getEntriesByName(key).length === 0)
                  performance.mark(key)
              })
              observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-entity-id'] })
            }, { selector: marker, expected: workflow?.text })
          }
          await page.goto(base + route, { waitUntil: 'commit', timeout: 60000 })
          await page.locator(marker).first().waitFor({ timeout: 30000 }).catch(async (error) => {
            console.error(calls, (await page.locator('body').textContent() ?? '').slice(-500))
            throw error
          })
          await page.waitForLoadState('networkidle', { timeout: 60000 })
          if (workflow?.text)
            await page.locator(marker).filter({ hasText: new RegExp(workflow.text) }).first().waitFor({ timeout: 5000 })
          await page.evaluate(() => document.fonts.ready.then(() => undefined))
          const metrics = await page.evaluate((selector) => {
            const element = document.querySelector(selector)!
            const key = element.getAttribute('data-entity-id') ?? selector
            const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
            const bytes = (match: string) => resources.filter(r => r.name.endsWith(match)).reduce((sum, r) => sum + r.encodedBodySize, 0)
            const shifts = performance.getEntriesByName('edaya:shift') as PerformanceMark[]
            let cls = 0
            let start = -Infinity
            let previous = -Infinity
            let score = 0
            for (const shift of shifts) {
              if (shift.startTime - previous >= 1000 || shift.startTime - start >= 5000) {
                start = shift.startTime
                score = 0
              }
              score += shift.detail
              previous = shift.startTime
              cls = Math.max(cls, score)
            }
            return {
              cls: Number(cls.toFixed(5)),
              ms: Math.round(performance.getEntriesByName(key)[0]!.startTime),
              sessionMs: Math.round(resources.find(r => r.name.endsWith('/auth/edaya/session'))!.startTime),
              js: bytes('.js'),
              fonts: bytes('.woff2'),
            }
          }, marker)
          if (workspaces && failed.size)
            throw new Error('Query failure in ' + route + ' ' + [...failed].join(', '))
          const business = calls.filter(path => path.startsWith('/core/') && !/^\/core\/(authorization|onboarding|files|inbox)\//.test(path) && !path.startsWith('/core/entities/staff-members/ci-'))
          const row = { ...(alternate ? { variant } : {}), profile, route, state, ...metrics, calls: calls.length, business: business.length, responseBytes, options, search: 0 }
          if (!workflow && state === 'warm' && route.startsWith('/school/')) {
            const before = calls.length
            const input = page.locator('input[placeholder*="echerch" i]:visible, input[type=search]:visible, main input[type=text]:visible').last()
            await input.pressSequentially('kon', { delay: 95, timeout: 4000 })
            await page.waitForURL(url => url.searchParams.get('q') === 'kon', { timeout: 5000 })
            await page.waitForLoadState('networkidle')
            await page.waitForTimeout(600)
            row.search = calls.length - before
          }
          if (process.env.EDAYA_PERF_BUDGETS === '1') {
            const check = (ok: boolean, name: string) => {
              if (!ok)
                throw new Error(name + ' budget failed ' + JSON.stringify(row))
            }
            check(calls.filter(path => path === '/auth/edaya/session').length === 1, 'session')
            if (workspaces) {
              const expectQuery = (key: string) => check(calls.filter(path => path === '/core/queries/get-' + key).length === 1, key)
              expectQuery('staff-shell-supplement')
              check(!calls.includes('/core/queries/get-app-shell-counts'), 'duplicate shell counts')
              if (route === '/school/students/ci-s1') {
                expectQuery('student-profile')
                expectQuery('student-notes-with-authors')
                expectQuery('student-contacts')
                check(!calls.includes('/core/entities/staff-members/list'), 'full staff directory in notes')
              }
              if (route.includes('/staff/'))
                expectQuery('staff-profile')
              if (route.includes('/guardians/'))
                expectQuery('guardian-profile')
              if (route.endsWith('/attendance'))
                expectQuery('class-attendance-overview')
            }
            if (route === '/dashboard' && state === 'cold') {
              // FontFaceSet.load also fetches the fallback face and changes warm-cache measurements.
              const accented = await page.evaluate(() => {
                const loaded = Array.from(document.fonts).filter(face => face.status === 'loaded')
                return ['Inter', 'Poppins'].every(name => loaded.some(face => face.family === name && face.unicodeRange.includes('U+0-FF')))
              })
              check(accented, 'Latin fonts')
              check(row.js > 0 && row.js <= 260000, 'JavaScript')
              check(row.fonts > 0 && row.fonts <= 150000, 'fonts')
            }
            if (route.includes('timetable'))
              check(row.calls <= 20, 'timetable')
            if (!workflow && route.startsWith('/school/')) {
              const expected = '/core/directory/' + route.split('/').at(-1)
              check(calls.filter(path => path === expected).length === (state === 'warm' ? 2 : 1), 'directory')
              if (state === 'warm' && route !== '/school/students')
                check(row.search === 1, 'search')
            }
          }
          if (alternate && i % 2) {
            const other = rows.at(-2)
            const candidate = variant === 'candidate' ? row : other
            const reference = variant === 'baseline' ? row : other
            if (!reference || !candidate || reference.route !== route || reference.state !== state || Number(candidate.business) > Number(reference.business) || Number(candidate.calls) > Number(reference.calls))
              throw new Error(`SQL switch increased requests for ${route} ${state}`)
          }
          rows.push(row)
          await Bun.write(out, JSON.stringify(rows, null, 2))
          console.log(JSON.stringify(row))
          if (process.env.EDAYA_PERF_TRACE)
            console.log(calls.join(' '))
        }
        await context.close()
      }
    }
  }
  if (process.env.EDAYA_PERF_SIZE === 'large' && process.env.EDAYA_PERF_BUDGETS === '1') {
    constrained = false
    await verifyLargeDirectory(browser, base, api)
  }
  if (!rows.length)
    throw new Error('No matching performance conditions')
}
finally {
  await browser.close()
  server.stop(true)
}
