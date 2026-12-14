import type { Scenario } from '@edaya/mock-api'
import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import process from 'node:process'

import { createScenario, startMockApi } from '@edaya/mock-api'
import { stageContext } from '../repo/ops/qualification'
import { journeyFingerprint } from './coverage/evidence'
import { assertRegistry, inventory, scheduled, verifyReport, verifyVisualReport } from './coverage/registry'
import baseline from './coverage/responsibilities.json'

const start = performance.now()
const root = resolve(import.meta.dir, '../..')
const host = '127.0.0.1'
const suite = process.argv[2]
const api = startMockApi(Number(process.env.EDAYA_BROWSER_PORT ?? 0))
const serverMs = performance.now() - start
const key = randomUUID()
const sessions = new Map<string, { state: Scenario, close: () => void }>()
const apps = ['webapp', 'webadmin'] as const

function serveApp(name: typeof apps[number], state: Scenario) {
  const base = process.env.EDAYA_BROWSER_BUILD
    ? resolve(process.env.EDAYA_BROWSER_BUILD, name)
    : resolve(root, 'apps', name, '.svelte-kit/preview')
  const immutable = resolve(base, '_app/immutable') + sep
  const server = Bun.serve({
    hostname: host,
    port: 0,
    async fetch(req) {
      const path = resolve(base, `.${decodeURIComponent(new URL(req.url).pathname)}`)
      if (path !== base && !path.startsWith(base + sep))
        return new Response(null, { status: 404 })
      const file = Bun.file(path)
      if (path !== base && await file.exists()) {
        return new Response(file, {
          headers: { 'cache-control': path.startsWith(immutable) ? 'private, max-age=31536000, immutable' : 'no-store' },
        })
      }
      if (!req.headers.get('accept')?.includes('text/html'))
        return new Response(null, { status: 404 })
      return new Response(Bun.file(resolve(base, '200.html')), { headers: { 'cache-control': 'no-store' } })
    },
  })
  const unregister = api.register(server.url.origin, state)
  return { origin: server.url.origin, close() {
    unregister()
    server.stop(true)
  } }
}

// The browser has no access to the private fixture channel.
const control = Bun.serve({
  hostname: host,
  port: 0,
  async fetch(req) {
    if (req.headers.has('origin') || req.headers.get('authorization') !== key)
      return new Response(null, { status: 403 })
    if (req.method === 'POST') {
      const state = createScenario((await req.json()).seed)
      const id = randomUUID()
      const staff = serveApp('webapp', state)
      const admin = serveApp('webadmin', state)
      sessions.set(id, { state, close() {
        staff.close()
        admin.close()
      } })
      return Response.json({ id, staff: staff.origin, admin: admin.origin, api: api.url })
    }
    const id = new URL(req.url).pathname.slice(1)
    const record = sessions.get(id)
    if (!record)
      return new Response(null, { status: 404 })
    const { state } = record
    if (req.method === 'DELETE') {
      record.close()
      sessions.delete(id)
    }
    if (req.method === 'PUT') {
      const { operation, fault } = await req.json()
      state.faults.set(operation, fault)
    }
    return Response.json({ issues: state.issues, calls: state.calls, mailbox: state.mailbox })
  },
})
async function run() {
  const evidence = resolve(root, '.ci-evidence/frontend')
  rmSync(resolve(evidence, 'reconciliation.json'), { force: true })
  const visual = suite === 'visual'
  const metadata = {
    suite: suite ?? 'all',
    release: false,
    externalBuild: Boolean(process.env.EDAYA_BROWSER_BUILD),
    referenceCapture: process.env.EDAYA_CAPTURE_REFERENCE === '1',
    reviewed: visual && !process.env.EDAYA_VISUAL_BASELINE,
    input: await stageContext(),
    fingerprint: journeyFingerprint(),
  }
  await Bun.write(resolve(evidence, 'summary.json'), JSON.stringify({ ...metadata, status: 'running' }))
  const registered = scheduled().map(row => row.id)
  const rows = await inventory()
  assertRegistry(rows, baseline)
  await Bun.write(resolve(evidence, 'inventory.json'), JSON.stringify(rows))
  if (!process.env.EDAYA_BROWSER_BUILD) {
    const builds = await Promise.all(apps.map(async (name) => {
      const proc = Bun.spawn([process.execPath, 'run', 'build'], {
        cwd: resolve(root, 'apps', name),
        env: { ...process.env, EDAYA_BUILD_OUTPUT: 'preview', NODE_ENV: 'production', PUBLIC_API_URL: api.url, PUBLIC_APP_ENV: 'staging', PUBLIC_TEST_OTP_ACCESS: 'true' },
        stdout: 'ignore',
        stderr: 'inherit',
      })
      return proc.exited
    }))
    if (builds.some(code => code !== 0))
      throw new Error('Integration build failed')
  }
  const started = performance.now()
  const args = ['node', 'node_modules/playwright/cli.js', 'test']
  if (suite)
    args.push('--project', suite)
  else args.push('--project', 'webapp', '--project', 'webadmin', '--project', 'cross-app')
  const proc = Bun.spawn(args, {
    cwd: import.meta.dir,
    env: { ...process.env, EDAYA_CONTROL: control.url.origin, EDAYA_CONTROL_KEY: key },
    stdout: 'inherit',
    stderr: 'inherit',
  })
  const code = await proc.exited
  if (code !== 0)
    throw new Error('Browser execution failed')
  const report = await Bun.file(resolve(evidence, 'playwright.json')).json()
  if (metadata.fingerprint !== journeyFingerprint())
    throw new Error('Frontend sources changed during the browser run')
  const results = visual ? [] : verifyReport(report, suite)
  const completed = new Set(results.map(row => row.id))
  const images = visual ? verifyVisualReport(report, metadata.referenceCapture) : undefined
  await Bun.write(resolve(evidence, 'summary.json'), JSON.stringify({
    status: 'passed',
    ...metadata,
    pending: registered.filter(id => !completed.has(id)),
    serverMs,
    setupMs: started - start,
    executionMs: performance.now() - started,
    totalMs: performance.now() - start,
    results,
    images,
  }, null, 2))
}
run().catch((error) => {
  process.exitCode = 1
  console.error(error)
}).finally(() => {
  for (const record of sessions.values()) record.close()
  control.stop(true)
  api.close()
})
