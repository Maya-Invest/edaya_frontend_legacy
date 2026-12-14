import { once } from 'node:events'
import { readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { BROWSER_SUITE_DIRECTORIES, FOCUSED_BROWSER_SUITES } from './browser-suites'
import { checkClient } from './client'
import { checkIntegrationDiskSpace } from './disk'
import { integrationEvidence } from './evidence'
import { beginIntegrationAttempt } from './integration'
import { assertCommittedSource, digest, root, run, sha, verifyBackend, waitForUrl } from './runtime'
import { Services } from './services'

const backend = resolve(process.env.EDAYA_RUST_ROOT ?? resolve(root, '../edaya_backend_rust'))
const app = resolve(root, 'apps/webapp')

async function withWorker(label: string, port: number, demo: boolean, env: NodeJS.ProcessEnv, task: (env: NodeJS.ProcessEnv) => Promise<void>) {
  const services = new Services()
  try {
    const server = services.start(label, ['cargo', 'xtask', 'serve', '--reuse-build', '--label', label, '--port', String(port), ...(demo ? ['--demo'] : [])], backend, env)
    const stream = createInterface({ input: server.stdout! })
    const stopped = new AbortController()
    stream.once('close', () => stopped.abort(new Error('Worker stopped before reporting readiness')))
    const signal = AbortSignal.any([stopped.signal, AbortSignal.timeout(120000)])
    const [line] = await once(stream, 'line', { signal })
    const ready = JSON.parse(line)
    const api = `http://127.0.0.1:${port}`
    if (!ready.ready || ready.url !== api || ready.schemaFingerprint !== checkClient(false).schemaFingerprint)
      throw new Error('Rust Worker contract or origin mismatch')
    await task({ ...env, EDAYA_TEST_OTP_FILE: ready.otp, EDAYA_TEST_CLOCK_FILE: ready.clock, EDAYA_TEST_POLICY_FILE: ready.policy })
    services.assertRunning()
  }
  finally {
    await services.stop('rust-worker.json')
  }
}

async function buildWorker(allowReuse: boolean) {
  if (digest(readFileSync(resolve(backend, 'contracts/openapi.json'))) !== checkClient(false).schemaFingerprint)
    throw new Error('Prepared client contract differs from Rust Worker')
  if (!allowReuse || process.env.EDAYA_RUST_REUSE_BUILD !== '1')
    await run(['cargo', 'xtask', 'build', 'fixtures'], { cwd: backend, timeout: 3600000 })
}

async function diagnostic(label: string) {
  const runId = crypto.randomUUID()
  beginIntegrationAttempt(runId, label)
  await buildWorker(true)
  return runId
}

export async function performanceTests() {
  await diagnostic('rust-performance')
  await measurePerformance()
}

async function measurePerformance(release = false) {
  const output = resolve(root, '.ci-evidence/rust-performance.json')
  rmSync(output, { force: true })
  const port = 14173
  const api = `http://127.0.0.1:${port + 1}`
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    EDAYA_FRONTEND_ROOT: root,
    EDAYA_PERF_PORT: String(port),
    WRANGLER_SEND_METRICS: 'false',
    API_URL: api,
    EDAYA_BUILD_OUTPUT: 'preview',
    EDAYA_PERF_BUILD: resolve(root, 'apps/webapp/.svelte-kit/preview'),
    EDAYA_PERF_PROFILES: 'local',
    EDAYA_PERF_RUNS: release ? '1' : process.env.EDAYA_PERF_RUNS ?? '1',
    EDAYA_PERF_ALTERNATE_SQL: '0',
    EDAYA_PERF_BUDGETS: '1',
    EDAYA_PERF_WORKSPACES: 'append',
    VITE_WORKSPACE_QUERIES: 'shell,student,guardian,staff,attendance,contacts,notes',
    PUBLIC_API_URL: api,
    PUBLIC_APP_ENV: 'production',
    PUBLIC_TEST_OTP_ACCESS: 'false',
    EDAYA_PERF_OUT: output,
  }
  delete env.BACKEND_ROOT
  await run(['bun', 'run', 'build'], { cwd: app, env, inheritEnv: false })
  await withWorker('web-performance', port + 1, true, env, async (vars) => {
    await run(['bun', 'scripts/performance.ts', '--rust'], { cwd: app, env: vars, inheritEnv: false, timeout: 30 * 60000 })
  })
}

export async function rustIntegration(selected?: string, benchmark = false) {
  const runId = await diagnostic(selected ?? (benchmark ? 'rust-benchmark' : 'rust'))
  await runSuites(runId, selected, benchmark)
}

// Only this path can supply a qualifying real-browser stage. Diagnostics may
// reuse a local Worker, while qualification builds the pinned source once.
export async function qualifyRust() {
  const runId = crypto.randomUUID()
  beginIntegrationAttempt(runId)
  await assertCommittedSource(['bun.lock'])
  const commit = sha(process.env.CI_RUST_SHA ?? (process.env.CI ? '' : await run(['git', 'rev-parse', 'HEAD'], { cwd: backend, quiet: true })))
  await verifyBackend(backend, commit)
  checkIntegrationDiskSpace('Before Rust build')
  await buildWorker(false)
  const worker = resolve(backend, '.local/worker/index_bg.wasm')
  const workerSha256 = digest(readFileSync(worker))
  let success = false
  let passed = false
  try {
    await runSuites(runId)
    await measurePerformance(true)
    await verifyBackend(backend, commit)
    if (digest(readFileSync(worker)) !== workerSha256)
      throw new Error('Rust Worker changed during qualification')
    checkIntegrationDiskSpace('After Rust performance checks')
    success = true
  }
  finally {
    const runtime = success
      ? {
          commit,
          workerSha256,
          schemaFingerprint: checkClient().schemaFingerprint,
          performanceSha256: digest(readFileSync(resolve(root, '.ci-evidence/rust-performance.json'))),
        }
      : undefined
    passed = await integrationEvidence(runId, success, runtime)
  }
  if (!passed)
    throw new Error('Missing complete successful Rust browser qualification evidence')
}

async function runSuites(runId: string, selected?: string, benchmark = false) {
  const wanted = new Set(selected ? [selected] : Object.keys(BROWSER_SUITE_DIRECTORIES))
  const port = Number(process.env.EDAYA_CLIENT_PORT ?? (benchmark ? 14985 : 14986))
  const api = `http://127.0.0.1:${port}`
  const sitePort = benchmark ? '4173' : '14173'
  const site = `http://127.0.0.1:${sitePort}`
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    EDAYA_FRONTEND_ROOT: root,
    API_URL: api,
    EDAYA_API_URL: api,
    PUBLIC_API_URL: api,
    EDAYA_TEST_API_URL: api,
    SEED_API_URL: api,
    SEED_APP_ORIGIN: site,
    SEED_REFERENCE_DATE: '2026-09-17',
    EDAYA_FIXTURE_PLATFORM_EMAIL: 'fixture-admin@edaya.test',
    EDAYA_FIXTURE_SETTLE_TOKEN: crypto.randomUUID(),
    EDAYA_INTEGRATION_RUN_ID: runId,
    EDAYA_ADMIN_FIXTURE_API: 'http://127.0.0.1:14987',
    WEBAPP_URL: site,
    WEBAPP_READINESS_PATH: '/login',
    INTEGRATION_FAIL_ON: 'not_ok',
    PUBLIC_APP_ENV: 'staging',
    PUBLIC_TEST_OTP_ACCESS: 'true',
    PUBLIC_ALLOW_SCHOOL_REGISTRATION: 'false',
    WRANGLER_SEND_METRICS: 'false',
  }
  for (const key of ['SEED_AUTH_SESSIONS_FILE', 'BACKEND_ROOT', 'SEED_SCHOOL_ID'])
    delete env[key]
  const failures: string[] = []
  const bin = (name: string) => resolve(app, 'node_modules/.bin', name)
  const invoke = (cmd: string[], vars = env) => run(cmd, { cwd: app, env: vars, inheritEnv: false, timeout: 3600000 })
  const dirs = selected === 'webadmin' ? ['apps/webadmin'] : selected || benchmark ? ['apps/webapp'] : ['apps/webapp', 'apps/webadmin']
  for (const dir of dirs) {
    const cwd = resolve(root, dir)
    await run([resolve(cwd, 'node_modules/.bin/svelte-kit'), 'sync'], { cwd, env })
  }
  async function suite(name: string, vars = env) {
    checkIntegrationDiskSpace(name)
    console.log('Running', name)
    try {
      await invoke(name === 'demo' ? ['bun', 'test', 'tests/integration/demo-dry-run/demo-dry-run.test.ts'] : ['bun', 'run', `test:integration:${name}`], vars)
    }
    catch {
      failures.push(name)
    }
  }
  if (!benchmark && wanted.has('webadmin'))
    await withWorker('admin', 14987, false, env, vars => suite('webadmin', vars))
  const groups = {
    built: ['availability', 'onboarding', 'provisioned'],
    isolated: FOCUSED_BROWSER_SUITES.filter(s => !s.seeded).map(s => s.name),
    seeded: ['demo', ...FOCUSED_BROWSER_SUITES.filter(s => s.seeded).map(s => s.name)],
  }
  for (const [group, names] of Object.entries(groups)) {
    const active = names.filter(n => wanted.has(n))
    if (benchmark ? group !== 'built' : !active.length)
      continue
    const dev = group === 'seeded'
    const vars = dev ? { ...env, NODE_ENV: 'development', PUBLIC_APP_ENV: 'development', WEBAPP_URL: 'http://127.0.0.1:14174', DEMO_DRY_RUN_OUT_DIR: resolve(app, '.demo-dry-run') } : env
    if (!dev)
      await invoke([bin('vite'), 'build', '--logLevel', 'error'], { ...env, NODE_ENV: 'production', ...(group === 'built' ? { VITE_WORKSPACE_QUERIES: 'shell' } : {}) })
    const preview = new Services()
    try {
      preview.start('preview', dev ? [bin('vite'), 'dev', '--host', '127.0.0.1', '--port', '14174', '--strictPort'] : [bin('wrangler'), 'dev', '--local', '--ip', '127.0.0.1', '--port', sitePort], app, vars)
      await waitForUrl(`${vars.WEBAPP_URL}/login`, 120, () => preview.assertRunning())
      if (benchmark) {
        await withWorker('web-benchmark', port, true, vars, e => invoke(['node', 'scripts/rust-benchmark.mjs'], e).then(() => {}))
      }
      else if (group === 'built') {
        for (const name of active)
          await withWorker(`web-${name}`, port, false, vars, e => suite(name, e))
      }
      else {
        await withWorker(`web-${group}`, port, dev, vars, async (e) => {
          for (const name of active)
            await suite(name, e)
        })
      }
    }
    finally {
      await preview.stop('rust-preview.json')
    }
  }
  if (!selected && !benchmark)
    await suite('coverage')
  if (failures.length)
    throw new Error(`Unsuccessful suites: ${failures.join(', ')}`)
}
