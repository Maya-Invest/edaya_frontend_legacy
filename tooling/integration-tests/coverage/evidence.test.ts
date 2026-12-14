import { expect, test } from 'bun:test'
import reviewed from '../visual/reviewed.json'
import { validateFrontendRun, validateVisualRun } from './evidence'
import { requiredCheckpoints, scheduled, visualMatrix } from './registry'

const input = {
  sourceCommit: 'source', backendCommit: 'backend', clientChecksum: 'client',
  lockSha256: 'lock', environment: 'staging', runId: '123', attempt: '2',
}
const results = scheduled().map(({ id }) => ({ id, durationMs: 1, checkpoints: requiredCheckpoints(id) }))
const full = { input, fingerprint: 'current', status: 'passed', suite: 'all', externalBuild: false, release: false, referenceCapture: false, pending: [], results }

test('only current complete application runs can accompany qualification', () => {
  validateFrontendRun(JSON.parse(JSON.stringify(full)), input, 'current')
  for (const key of Object.keys(input))
    expect(() => validateFrontendRun(full, { ...input, [key]: 'stale' }, 'current')).toThrow()
  for (const change of [
    { fingerprint: 'previous' }, { suite: 'webapp' }, { status: 'running' }, { externalBuild: true }, { release: true },
    { referenceCapture: true }, { pending: ['W01'] }, { results: results.slice(1) },
    { results: [...results, results[0]!] },
    { results: results.map(row => ({ ...row, checkpoints: [] })) },
    { results: results.map(row => ({ ...row, durationMs: -1 })) },
  ])
    expect(() => validateFrontendRun({ ...full, ...change }, input, 'current')).toThrow()
})

test('only exact, current reviewed comparisons satisfy the visual gate', () => {
  const images = [...visualMatrix().values()].flat().sort()
  expect(Object.keys(reviewed).sort()).toEqual(images.map(name => name + '.png').sort())
  expect(Object.values(reviewed).every(hash => /^[0-9a-f]{64}$/.test(hash))).toBe(true)
  const visual = { ...full, results: [], suite: 'visual', reviewed: true, images }
  validateVisualRun(visual, input, 'current')
  for (const change of [
    { images: images.slice(1) }, { images: [...images, images[0]!] }, { reviewed: false },
    { input: { ...input, attempt: 'old' } }, { fingerprint: 'old' }, { suite: 'all' },
    { status: 'failed' }, { referenceCapture: true }, { externalBuild: true },
  ])
    expect(() => validateVisualRun({ ...visual, ...change }, input, 'current')).toThrow()
})
