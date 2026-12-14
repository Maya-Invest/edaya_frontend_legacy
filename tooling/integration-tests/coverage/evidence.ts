import type { StageContext } from '../../repo/ops/qualification'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { sourceFingerprint } from '../../repo/ops/execution-metadata'
import { digest, hashes, root } from '../../repo/ops/runtime'
import { stageContext } from '../../repo/ops/qualification'
import { assertRegistry, inventory, requiredCheckpoints, scheduled, visualMatrix } from './registry'
import baseline from './responsibilities.json'

// Local runs can share a Git revision while the app, mocks or assertions change.
export function journeyFingerprint() {
  const base = resolve(root, 'tooling/integration-tests')
  const sources = ['coverage', 'fixtures', 'journeys', 'visual', '../mock-api/src', '../../packages/web-testing/src']
  const files = ['run.ts', 'playwright.config.ts', 'package.json', '../mock-api/package.json']
  return digest(JSON.stringify([
    sourceFingerprint(),
    ...sources.map(path => hashes(resolve(base, path))),
    ...files.map(path => digest(readFileSync(resolve(base, path)))),
  ]))
}

interface BrowserSummary {
  fingerprint: string
  input: StageContext
  suite: string
  status: string
  release: boolean
  referenceCapture: boolean
  externalBuild: boolean
  pending: string[]
  results: { id: string, checkpoints: string[], durationMs: number }[]
}

// This check supplements the real browser gate. It never writes a qualification stage.
export function validateFrontendRun(summary: BrowserSummary, expected: StageContext, fingerprint: string) {
  if (!fingerprint || summary?.fingerprint !== fingerprint || summary.status !== 'passed' || summary.suite !== 'all' || summary.release !== false
    || summary.referenceCapture !== false || summary.externalBuild !== false
    || !isDeepStrictEqual(summary.input, expected) || !isDeepStrictEqual(summary.pending, [])
    || !Array.isArray(summary.results))
    throw new Error('Incomplete or mismatched frontend browser evidence')
  const pending = new Set(scheduled().map(row => row.id))
  for (const { id, checkpoints, durationMs } of summary.results) {
    if (!pending.delete(id) || !Number.isFinite(durationMs) || durationMs < 0
      || !isDeepStrictEqual(checkpoints, requiredCheckpoints(id)))
      throw new Error('Unexpected, duplicate or incomplete browser result')
  }
  if (pending.size) throw new Error('Missing frontend browser results')
}

export function validateVisualRun(summary: BrowserSummary & { reviewed: boolean, images: string[] }, expected: StageContext, fingerprint: string) {
  const images = [...visualMatrix().values()].flat().sort()
  if (!fingerprint || summary?.fingerprint !== fingerprint || summary.status !== 'passed' || summary.suite !== 'visual'
    || summary.reviewed !== true || summary.release !== false || summary.referenceCapture !== false || summary.externalBuild !== false
    || !isDeepStrictEqual(summary.input, expected) || !isDeepStrictEqual(summary.images, images))
    throw new Error('Incomplete or mismatched visual comparison evidence')
}

if (import.meta.main) {
  const expected = await stageContext()
  const base = '.ci-evidence/frontend/'
  const fingerprint = journeyFingerprint()
  validateFrontendRun(await Bun.file(base + 'summary.json').json(), expected, fingerprint)
  if (Bun.argv.includes('--with-visual'))
    validateVisualRun(await Bun.file('.ci-evidence/visual/summary.json').json(), expected, fingerprint)
  const rows = await inventory()
  assertRegistry(rows, baseline)
  if (!isDeepStrictEqual(await Bun.file(base + 'inventory.json').json(), rows))
    throw new Error('Frontend coverage differs from the prepared source')
  console.log('Frontend journey identity and coverage verified.')
}
