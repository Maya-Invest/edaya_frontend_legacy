import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { BROWSER_SUITE_DIRECTORIES } from './browser-suites'
import { checkClient } from './client'
import { digest, environment, files, root, run, sha, writeJson } from './runtime'

export const validationStages = ['quality', 'unit', 'build'] as const
export const requiredStages = [...validationStages, 'integration'] as const
export interface StageContext {
  sourceCommit: string
  backendCommit: string
  clientChecksum: string
  lockSha256: string
  environment: string
  runId: string
  attempt: string
}
export interface StageEvidence extends StageContext {
  stage: string
  status: 'running' | 'passed' | 'failed'
  durationMs: number
}
export interface RustEvidence {
  commit: string
  schemaFingerprint: string
  workerSha256: string
  performanceSha256: string
}

export interface QualificationEvidence extends StageContext {
  runtime: RustEvidence
  checks: { verification: boolean, integration: boolean, client: boolean }
  stages: StageEvidence[]
}

export async function stageContext(target = process.env.CI_TARGET ?? 'staging'): Promise<StageContext> {
  const client = checkClient(false)
  const clientChecksum = digest(readFileSync(resolve(root, '.generated/client.json')))
  const lockSha256 = digest(readFileSync(resolve(root, 'bun.lock')))
  const dependencies = JSON.parse(readFileSync(resolve(root, '.generated/dependencies.json'), 'utf8'))
  if (dependencies.clientChecksum !== clientChecksum || dependencies.lockSha256 !== lockSha256)
    throw new Error('Prepared dependency inputs differ from qualification inputs')
  const sourceCommit = sha(await run(['git', 'rev-parse', 'HEAD'], { quiet: true }))
  if (process.env.CI_SOURCE_SHA && process.env.CI_SOURCE_SHA !== sourceCommit)
    throw new Error('Frontend checkout differs from prepared input')
  return { sourceCommit, backendCommit: client.backendCommit, clientChecksum, lockSha256, environment: environment(target), runId: process.env.GITHUB_RUN_ID ?? 'local', attempt: process.env.GITHUB_RUN_ATTEMPT ?? process.env.EDAYA_QUALIFICATION_ATTEMPT ?? 'local' }
}

export function validateStageEvidence(records: StageEvidence[], expected: StageContext, stages: readonly string[] = requiredStages): void {
  if (!Array.isArray(records) || records.length !== stages.length)
    throw new Error('Missing or duplicate qualification stages')
  for (const stage of stages) {
    const matches = records.filter(record => record?.stage === stage)
    const record = matches[0]
    if (matches.length !== 1 || !record || record.status !== 'passed' || !Number.isFinite(record.durationMs) || record.durationMs < 0
      || Object.entries(expected).some(([key, value]) => record[key as keyof StageContext] !== value)) {
      throw new Error(`Missing, failed or mismatched stage: ${stage}`)
    }
  }
}

export function validateQualificationEvidence(record: QualificationEvidence, expected: StageContext): void {
  if (!record || Object.entries(expected).some(([key, value]) => record[key as keyof StageContext] !== value)
    || record.checks?.verification !== true || record.checks?.integration !== true || record.checks?.client !== true) {
    throw new Error('Missing successful matching qualification evidence')
  }
  validateRustIdentity(record.runtime)
  if (record.runtime.commit !== expected.backendCommit)
    throw new Error('Rust runtime differs from prepared client revision')
  validateStageEvidence(record.stages, expected)
}

function validateRustIdentity(runtime: RustEvidence) {
  if (!runtime || !/^[a-f0-9]{40}$/.test(runtime.commit)
    || [runtime.workerSha256, runtime.performanceSha256, runtime.schemaFingerprint].some(value => !/^[a-f0-9]{64}$/.test(value))) {
    throw new Error('Incomplete Rust runtime evidence')
  }
}

export const performanceRoutes = [
  '/',
  '/dashboard',
  '/school/guardians',
  '/school/students',
  '/school/staff',
  '/school/teachers',
  '/classes/ci-6a/timetable',
  '/school/students/ci-s1',
  '/school/staff/ci-st3?q=nonexistent',
  '/school/guardians/ci-g1?q=nonexistent',
  '/classes/ci-6b/attendance',
]

export function validateRustPerformance(runtime: RustEvidence, commit: string, schema: string, performance: Uint8Array) {
  validateRustIdentity(runtime)
  if (runtime.commit !== sha(commit) || runtime.schemaFingerprint !== schema || runtime.performanceSha256 !== digest(performance))
    throw new Error('Rust runtime, contract or performance evidence mismatch')
  const pending = new Set(performanceRoutes.flatMap(route => ['cold', 'warm'].map(state => state + route)))
  const samples = JSON.parse(new TextDecoder().decode(performance))
  if (!Array.isArray(samples) || samples.some(row => !row || !['cold', 'warm'].includes(row.state) || typeof row.route !== 'string' || row.profile !== 'local' || !Number.isFinite(row.ms) || row.ms < 0
    || !pending.delete(row.state + row.route)) || pending.size) {
    throw new Error('Incomplete Rust performance samples')
  }
}

export function validateIntegrationEvidence(record: any, expected: StageContext): void {
  if (!record || record.passed !== true || !record.runId || record.commit !== expected.sourceCommit
    || record.backendCommit !== expected.backendCommit || record.clientChecksum !== expected.clientChecksum || record.lockSha256 !== expected.lockSha256
    || record.githubRunId !== expected.runId || record.attempt !== expected.attempt || record.environment !== expected.environment) {
    throw new Error('Missing successful matching browser evidence')
  }
  validateRustIdentity(record.runtime)
  if (record.runtime.commit !== expected.backendCommit)
    throw new Error('Rust runtime differs from prepared client revision')
  const suites = Object.keys(BROWSER_SUITE_DIRECTORIES)
  if (!record.suites || Object.keys(record.suites).length !== suites.length || suites.some((name) => {
    const suite = record.suites[name]
    return !suite || suite.present !== true || suite.completed !== true || suite.current !== true || suite.passed !== true
      || !(suite.counts?.total > 0) || suite.counts.passed !== suite.counts.total || suite.counts.failed !== 0
      || (suite.counts.skipped ?? 0) !== 0 || (suite.counts.blocked ?? 0) !== 0
  })) {
    throw new Error('Incomplete browser suite evidence')
  }
}

export async function recordStage(stage: string, action: () => Promise<unknown>, target?: string, directory: 'stages' | 'quality' = 'stages'): Promise<void> {
  const path = resolve(root, `.ci-evidence/${directory}/${stage}.json`)
  rmSync(path, { force: true })
  const record: StageEvidence = { ...await stageContext(target), stage, status: 'running', durationMs: 0 }
  writeJson(path, record)
  const started = performance.now()
  try {
    await action()
    validateStageEvidence([{ ...record, status: 'passed' }], await stageContext(target), [stage])
    record.status = 'passed'
  }
  catch (error) {
    record.status = 'failed'
    throw error
  }
  finally {
    record.durationMs = performance.now() - started
    writeJson(path, record)
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${stage}: ${record.status} (${Math.round(record.durationMs / 1000)}s)\n`)
  }
}

export function invalidateQualification(directory = root): void {
  rmSync(resolve(directory, '.ci-evidence/qualification.json'), { force: true })
  rmSync(resolve(directory, '.ci-evidence/validation.json'), { force: true })
  const path = resolve(directory, '.release/manifest.json')
  if (existsSync(path)) {
    const record = JSON.parse(readFileSync(path, 'utf8'))
    record.status = 'built'
    record.tests = []
    writeJson(path, record)
  }
}

export function resetQualification(directory = root): void {
  invalidateQualification(directory)
  for (const path of ['stages', 'quality', 'results.json', 'rust-performance.json', 'frontend'])
    rmSync(resolve(directory, '.ci-evidence', path), { force: true, recursive: true })
}

export async function finalizeQualification(target: string, mode: 'pr' | 'release'): Promise<void> {
  invalidateQualification()
  try {
    const context = await stageContext(target)
    const stages = files(resolve(root, '.ci-evidence/stages')).filter(path => path.endsWith('.json')).map(path => JSON.parse(readFileSync(path, 'utf8')) as StageEvidence)
    validateStageEvidence(stages, context, mode === 'pr' ? validationStages : requiredStages)
    await run(['bun', '--no-env-file', 'tooling/integration-tests/coverage/evidence.ts'], { env: { ...process.env, CI_TARGET: target } })
    const { qualifyRelease, validateRelease } = await import('./release')
    await validateRelease(target)
    if (mode === 'pr') {
      writeJson(resolve(root, '.ci-evidence/validation.json'), { ...context, stages, releaseQualified: false })
      return
    }
    const browser = JSON.parse(readFileSync(resolve(root, '.ci-evidence/results.json'), 'utf8'))
    validateIntegrationEvidence(browser, context)
    const commit = context.backendCommit
    validateRustPerformance(browser.runtime, commit, checkClient().schemaFingerprint, readFileSync(resolve(root, '.ci-evidence/rust-performance.json')))
    writeJson(resolve(root, '.ci-evidence/qualification.json'), {
      ...context,
      runtime: browser.runtime,
      checks: { verification: true, integration: true, client: true },
      stages,
    } satisfies QualificationEvidence)
    await qualifyRelease(target)
  }
  catch (error) {
    invalidateQualification()
    throw error
  }
}
