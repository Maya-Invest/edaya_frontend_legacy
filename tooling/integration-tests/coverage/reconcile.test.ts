import { expect, test } from 'bun:test'
import { frontendCoverage, reconcile } from './reconcile'
import { assertRegistry, inventory, requiredCheckpoints, scheduled } from './registry'
import baseline from './responsibilities.json'

const rows = await inventory()
const results = rows.filter(row => row.layer === 'unit' || row.layer === 'compatibility')
  .map(row => ({ owner: row.replacement, status: 'passed' }))
for (const owner of new Set(rows.flatMap(row => row.unit ? [row.unit] : [])))
  results.push({ owner, status: 'passed' })
const journeys = scheduled().map(({ id }) => ({ id, checkpoints: requiredCheckpoints(id) }))

test('reconciliation preserves every owner and leaves unmatched visual evidence open', () => {
  const ledger = reconcile(rows, results, journeys)
  expect(ledger.map(row => row.id).sort()).toEqual(baseline)
  expect(ledger.every(row => !row.retired)).toBe(true)
  expect(ledger.filter(row => row.observed === 'unverified')).toEqual(
    ledger.filter(row => row.layer === 'visual'),
  )
  expect(ledger.find(row => row.id === 'web.scenario.0195')).toMatchObject({
    observed: 'passed', replacement: 'provisioned/web.scenario.0195', candidate: 'W07',
  })
})

test('candidate overlap never replaces an absent, unsuccessful or duplicated primary result', () => {
  const owner = 'provisioned/web.scenario.0195'
  const rest = results.filter(row => row.owner !== owner)
  expect(() => reconcile(rows, rest, journeys)).toThrow('Missing results')
  for (const status of ['blocked', 'failed', 'skipped', 'pending']) {
    expect(() => reconcile(rows, [...rest, { owner, status }], journeys)).toThrow('unsuccessful')
  }
  expect(() => reconcile(rows, [...results, results[0]!], journeys)).toThrow('duplicate')
  expect(() => reconcile(rows, [...results, { owner: 'orphan', status: 'passed' }], journeys)).toThrow('Unexpected')
  expect(() => reconcile(rows, results.filter(row => !row.owner.includes('#/')), journeys)).toThrow('Missing results')
})

test('missing assertions and mismatched assignments cannot satisfy the inventory', () => {
  const incomplete = journeys.map(row => row.id === 'W16'
    ? { ...row, checkpoints: row.checkpoints.filter(name => name !== 'import-validated') }
    : row)
  expect(() => reconcile(rows, results, incomplete)).toThrow('web.scenario.0182')
  const change = (patch: Partial<typeof rows[number]>) => assertRegistry(
    rows.map(row => row.id === 'web.scenario.0195' ? { ...row, ...patch } : row), baseline,
  )
  expect(() => change({ layer: 'integration' })).toThrow('Invalid coverage owner')
  expect(() => change({ replacement: 'provisioned/web.scenario.0192' })).toThrow('Duplicate coverage owner')
  expect(() => change({ replacement: 'unregistered/web.scenario.0195' })).toThrow('Invalid coverage owner')
  expect(() => change({ checkpoints: ['teacher-portal'] })).toThrow('Missing candidate assertions')
})

test('a complete compatibility run cannot mask missing frontend units or partial suite evidence', () => {
  const missing = rows.find(row => row.id === 'web.scenario.0025')!.unit
  expect(() => reconcile(rows, results.filter(row => row.owner !== missing), journeys)).toThrow('Missing results')
  const group = rows.find(row => row.id === 'suite.subject-enrollment')!
  expect(() => assertRegistry(rows.map(row => row === group ? { ...row, suiteJourneys: [] } : row), baseline)).toThrow('suite assignment')
  expect(() => reconcile(rows, results, journeys.filter(row => row.id !== 'W38'))).toThrow()
  expect(rows.filter(row => row.layer === 'compatibility' && !row.unit && !row.candidate && !row.suiteJourneys)).toEqual([])
})

test('frontend coverage requires its own proof and cannot report a Rust or screenshot outcome', () => {
  const units = results.filter(row => row.owner.startsWith('tests/'))
  const ledger = frontendCoverage(rows, units, journeys)
  expect(ledger.length).toBe(rows.filter(row => row.layer !== 'visual').length)
  expect(ledger.every(row => row.unit || row.journey || row.suiteJourneys?.length)).toBe(true)
  expect(ledger.some(row => 'observed' in row || 'replacement' in row)).toBe(false)
  expect(() => frontendCoverage(rows, units.slice(1), journeys)).toThrow('Missing results')
  expect(() => frontendCoverage(rows, results, journeys)).toThrow('Unexpected')
  expect(() => frontendCoverage(rows, units, [...journeys, journeys[0]!])).toThrow('Duplicate')
})
