import type { Responsibility } from './registry'
import { readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { isDeepStrictEqual, stripVTControlCharacters } from 'node:util'
import { BROWSER_SUITE_DIRECTORIES } from '../../repo/ops/browser-suites'
import { readSuiteEvidence } from '../../repo/ops/evidence'
import { sourceFingerprint } from '../../repo/ops/execution-metadata'
import { stageContext } from '../../repo/ops/qualification'
import { root, run, writeJson } from '../../repo/ops/runtime'
import { journeyFingerprint, validateFrontendRun } from './evidence'
import { assertRegistry, inventory, verifyReport } from './registry'
import unitOwners from '../../../apps/webapp/tests/fixtures/frontend-owners.json'
import baseline from './responsibilities.json'

interface Result {
  owner: string
  status: string
}

interface Journey { id: string, checkpoints: string[] }

function validateResults(rows: Responsibility[], results: Result[], journeys: Journey[], includeRust: boolean) {
  assertRegistry(rows, baseline)
  const pending = new Set(rows.filter(row => row.layer === 'unit' || (includeRust && row.layer === 'compatibility')).map(row => row.replacement))
  for (const row of rows)
    if (row.unit) pending.add(row.unit)
  for (const { owner, status } of results) {
    if (!pending.delete(owner) || status !== 'passed')
      throw new Error('Unexpected, duplicate or unsuccessful result ' + owner)
  }
  if (pending.size) throw new Error('Missing results for ' + [...pending].join(', '))
  const checks = new Map(journeys.map(row => [row.id, new Set(row.checkpoints)]))
  if (checks.size !== journeys.length) throw new Error('Duplicate frontend journey')
  for (const row of rows) {
    if (row.suiteJourneys?.some(id => !checks.has(id)))
      throw new Error('Incomplete frontend suite evidence for ' + row.id)
    if (row.candidate) {
      const observed = checks.get(row.candidate)
      if (!row.checkpoints?.every(name => observed?.has(name)))
        throw new Error('Missing journey evidence for ' + row.id)
    }
  }
}

// A frontend assertion cannot prove a Rust suite passed.
export function frontendCoverage(rows: Responsibility[], units: Result[], journeys: Journey[]) {
  validateResults(rows, units, journeys, false)
  return rows.filter(row => row.layer !== 'visual').map(row => ({
    id: row.id, application: row.application, feature: row.feature, behavior: row.behavior,
    unit: row.layer === 'unit' ? row.replacement : row.unit,
    journey: row.candidate, checkpoints: row.checkpoints, suiteJourneys: row.suiteJourneys,
  }))
}

export function reconcile(rows: Responsibility[], results: Result[], journeys: Journey[]) {
  validateResults(rows, results, journeys, true)
  return rows.map((row) => {
    // The approved comparison set and the legacy screenshot catalog have different IDs.
    const observed = row.layer === 'visual' ? 'unverified' : 'passed'
    return { ...row, observed, retired: false }
  })
}

const webapp = resolve(root, 'apps/webapp')

// The runner validates the exact file, title, assertion count and outcome in a fresh JUnit report.
export function frontendUnits(): Result[] {
  const proc = Bun.spawnSync([process.execPath, 'scripts/unit-tests.ts'], {
    cwd: webapp,
    env: { ...process.env, NO_COLOR: '1' },
  })
  const log = stripVTControlCharacters(proc.stderr.toString() + proc.stdout.toString())
  if (proc.exitCode !== 0 || /^\((?:skip|todo|fail)\)/m.test(log))
    throw new Error('Frontend unit tests did not complete')
  const redirects = [...log.matchAll(/^\(pass\) redirects (.+?) to its exact destination/gm)].map(([, route]) => {
    const path = route!.replace('/(tabs)', '').replace('/[...path]', '').replaceAll('[[', '[').replaceAll(']]', ']')
    return { owner: 'tests/unit/legacy-redirects.test.ts#/' + path, status: 'passed' }
  })
  return [...redirects, ...[...new Set(Object.values(unitOwners))].map(owner => ({ owner, status: 'passed' }))]
}

function read(path: string) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

async function compatibility(runId: string, fingerprint: string) {
  if (!runId || typeof runId !== 'string') throw new Error('Missing browser run ID')
  // Reuse the executable matrix, catalog and demo checks, including their exact scenario IDs.
  await run(['bun', 'run', 'test:integration:coverage'], { cwd: webapp, env: { ...process.env, EDAYA_INTEGRATION_RUN_ID: runId } })
  const results: Result[] = []
  for (const [suite, directory] of Object.entries(BROWSER_SUITE_DIRECTORIES)) {
    const dir = resolve(webapp, directory)
    if (!readSuiteEvidence(dir, suite, fingerprint, runId).passed)
      throw new Error('Incomplete or stale browser suite ' + suite)
    results.push({ owner: suite + '/suite.' + suite, status: 'passed' })
    if (suite === 'provisioned') {
      for (const row of read(resolve(dir, 'qa-matrix-results.json')).results)
        results.push({ owner: suite + '/' + row.id, status: row.statut === 'OK' ? 'passed' : 'failed' })
    }
    else if (['webadmin', 'availability', 'onboarding'].includes(suite)) {
      const summary = read(resolve(dir, 'summary.json'))
      for (const row of summary.outcomes ?? summary.scenes)
        results.push({ owner: suite + '/' + (row.scenario ?? row.id), status: row.status })
    }
  }
  return results
}

if (import.meta.main) {
  const dir = resolve(root, '.ci-evidence/frontend')
  const standalone = process.argv[2] === '--frontend-only'
  if (process.argv.length > (standalone ? 3 : 2)) throw new Error('Expected only --frontend-only or no arguments')
  const output = resolve(dir, standalone ? 'frontend-coverage.json' : 'reconciliation.json')
  rmSync(output, { force: true })
  const rows = await inventory()
  const input = await stageContext()
  const summary = read(resolve(dir, 'summary.json'))
  validateFrontendRun(summary, input, journeyFingerprint())
  if (!isDeepStrictEqual(rows, read(resolve(dir, 'inventory.json')))
    || !isDeepStrictEqual(verifyReport(read(resolve(dir, 'playwright.json'))), summary.results))
    throw new Error('Browser evidence does not match the current inventory or report')
  if (standalone) {
    const ledger = frontendCoverage(rows, frontendUnits(), summary.results)
    if (journeyFingerprint() !== summary.fingerprint || !isDeepStrictEqual(summary, read(resolve(dir, 'summary.json'))))
      throw new Error('Sources or browser attempt changed during frontend reconciliation')
    writeJson(output, { scope: 'frontend-only', releaseQualified: false, input, fingerprint: summary.fingerprint, ledger })
    console.log(ledger.length + ' frontend assignments verified. Rust results and visual comparisons are separate.')
    process.exit(0)
  }
  const { runId } = read(resolve(root, '.ci-evidence/results.json'))
  const fingerprint = sourceFingerprint()
  const results = [...await compatibility(runId, fingerprint), ...frontendUnits()]
  const ledger = reconcile(rows, results, summary.results)
  const passed = ledger.filter(row => row.observed === 'passed').length
  if (journeyFingerprint() !== summary.fingerprint || read(resolve(root, '.ci-evidence/results.json')).runId !== runId)
    throw new Error('Sources or browser attempt changed during reconciliation')
  writeJson(output, {
    scope: 'nonvisual', releaseQualified: false, input, runId, fingerprint, journeyFingerprint: summary.fingerprint,
    passed, unverified: ledger.length - passed, ledger,
  })
  console.log(`${passed} responsibilities verified. ${ledger.length - passed} legacy visual entries require separate comparison.`)
}
