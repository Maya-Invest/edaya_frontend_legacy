import { mkdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import process from 'node:process'
import { chromium } from 'playwright'

const web = process.env.WEBAPP_URL
const apiOrigin = process.env.EDAYA_TEST_API_URL
if (new URL(apiOrigin).hostname !== '127.0.0.1')
  throw new Error('Local Worker required')
async function auth(path, body) {
  const res = await fetch(`${apiOrigin}/auth/edaya/${path}`, {
    method: 'POST',
    headers: { 'origin': web, 'content-type': 'application/json' },
    redirect: 'error',
    body: JSON.stringify(body),
  })
  if (!res.ok)
    throw new Error(`${path} HTTP ${res.status}`)
  return { data: await res.json(), cookies: res.headers.getSetCookie() }
}
const {
  data: { challenge },
} = await auth('otp/start', {
  kind: 'email',
  value: 'a.kone@ecole-ci.edaya.dev',
})
const {
  data: { otp },
} = await auth('testing/otp', { challenge })
const { cookies } = await auth('otp/verify', { challenge, code: otp })
if (!cookies.length)
  throw new Error('Missing Staff session')
const routes = [
  ['Dashboard', '/dashboard', /30\s*(?:enrolled students|élèves inscrits)/i],
  ['Students', '/school/students', /Fanta\s+Aka|Aka\s+Fanta/i],
  ['Teachers', '/school/teachers', /Touré/i],
  ['Guardians', '/school/guardians', /Mariam\s+Koné|Koné\s+Mariam/i],
  [
    'Dashboard revisit',
    '/dashboard',
    /30\s*(?:enrolled students|élèves inscrits)/i,
  ],
]
const inspect = process.argv.includes('--inspect')
const count = inspect ? 1 : Number(process.env.WEB_SAMPLES ?? 10)
if (!Number.isSafeInteger(count) || count < 1 || count > 1000)
  throw new Error('Expected 1 to 1000 WEB_SAMPLES')
const samples = []
const browser = await chromium.launch()
try {
  for (let i = inspect ? 0 : -1; i < count; i++) {
    const context = await browser.newContext({
      locale: 'en-US',
      timezoneId: 'UTC',
      viewport: { width: 1440, height: 960 },
      serviceWorkers: 'block',
    })
    await context.addCookies(
      cookies.map((line) => {
        const [pair] = line.split(';')
        const cut = pair.indexOf('=')
        return {
          name: pair.slice(0, cut),
          value: pair.slice(cut + 1),
          domain: '127.0.0.1',
          path: line.match(/;\s*path=([^;]+)/i)?.[1] ?? '/',
          httpOnly: /httponly/i.test(line),
          sameSite: 'Lax',
        }
      }),
    )
    const page = await context.newPage()
    const calls = []
    page.on('response', (r) => {
      const url = new URL(r.url())
      if (url.origin !== web)
        calls.push({ status: r.status(), url })
    })
    if (inspect) {
      page.on('pageerror', err =>
        console.log('Client error', err.name, err.message.slice(0, 100)))
    }
    for (const [index, [name, path, pattern]] of routes.entries()) {
      calls.length = 0
      let status = 'ok'
      const load = os.loadavg()[0]
      const start = performance.now()
      try {
        const suffix
          = path === '/dashboard'
            ? '/get-school-overview'
            : `/directory/${path.split('/').at(-1)}`
        await Promise.all([
          page.waitForResponse(
            r =>
              r
                .url()
                .split('?')[0]
                .startsWith(`${apiOrigin}/core/`)
                && new URL(r.url()).pathname.endsWith(suffix)
                && r.status() === 200,
            { timeout: 20000 },
          ),
          page.goto(web + path, {
            waitUntil: 'domcontentloaded',
            timeout: 30000,
          }),
        ])
        await page
          .getByText(pattern)
          .first()
          .waitFor({ state: 'visible', timeout: inspect ? 5000 : 15000 })
        await page.evaluate(
          () =>
            new Promise(done =>
              requestAnimationFrame(() => requestAnimationFrame(() => done())),
            ),
        )
      }
      catch (e) {
        status = e.name
      }
      const ms = performance.now() - start
      const api = calls.filter(c => c.url.origin === apiOrigin)
      const failures = api.filter(c => c.status >= 400)
      if (
        index === 0
        && !api.some(
          c =>
            c.url.pathname.endsWith('get-school-overview') && c.status === 200,
        )
      ) {
        status = 'missing overview'
      }
      if (failures.length)
        status = `HTTP ${failures[0].status}`
      if (inspect) {
        console.log(
          name,
          status,
          Math.round(ms),
          new URL(page.url()).pathname,
          api
            .map(c => `${c.url.pathname.split('/').at(-1)} ${c.status}`)
            .join(','),
        )
        console.log(
          (await page.locator('body').textContent() ?? '')
            .replace(/\s+/g, ' ')
            .slice(0, 730),
        )
      }
      if (i >= 0) {
        samples.push({
          name,
          round: i,
          status,
          ms,
          load,
          calls: api.length,
          failed: failures.length,
        })
      }
    }
    await context.close()
    console.log(
      'Browser',
      i,
      samples
        .slice(-5)
        .map(v => (v.status === 'ok' ? Math.round(v.ms) : v.status))
        .join(' '),
    )
  }
  mkdirSync('.ci-evidence', { recursive: true })
  writeFileSync(
    '.ci-evidence/rust-browser.json',
    JSON.stringify({ version: browser.version(), samples }),
  )
  if (samples.some(row => row.status !== 'ok'))
    throw new Error('Browser checks failed')
}
finally {
  await browser.close()
}
