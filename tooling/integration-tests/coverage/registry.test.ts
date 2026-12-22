import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'bun:test'
import baseline from './responsibilities.json'
import { assertRegistry, inventory, requiredCheckpoints, scheduled, validateJourneys, verifyReport, verifyVisualReport, visualMatrix } from './registry'

test('all existing owners and candidate IDs are registered and protected from silent removal', async () => {
  const rows = await inventory()
  assertRegistry(rows, baseline)
  expect(rows.map(row => row.id).sort()).toEqual(baseline)
  const linked = rows.find(row => row.id === 'web.scenario.0025')!
  expect(linked.unit).toContain('student-directory.test.ts#')
  expect(() => assertRegistry(rows.map(row => row === linked ? { ...row, unit: undefined } : row), baseline)).toThrow('unit assignment')
  expect(() => assertRegistry(rows.slice(1), baseline)).toThrow('Retired')
  expect(() => assertRegistry([...rows, rows[0]!], baseline)).toThrow('duplicate')
})

test('every active journey has a unique browser test under its owning project', () => {
  const root = resolve(import.meta.dir, '../journeys')
  const tests = [...new Bun.Glob('*/*.spec.ts').scanSync({ cwd: root })].flatMap((file) => {
    const source = readFileSync(resolve(root, file), 'utf8')
    expect(source).not.toMatch(/test\.(?:skip|only|fixme|fail)\b/)
    return [...source.matchAll(/\btest\(['"]([AWX]\d\d) /g)].map(match => file.split('/')[0] + '/' + match[1])
  })
  expect(tests.sort()).toEqual(scheduled().map(row => row.suite + '/' + row.id).sort())
})

test('a skipped, duplicated, missing or retried journey cannot supply passing evidence', () => {
  const passed = (title: string) => ({
    title,
    tests: [{ annotations: requiredCheckpoints(title.split(' ')[0]!).map(description => ({ type: 'checkpoint', description })), projectName: 'webapp', status: 'expected', expectedStatus: 'passed', results: [{ status: 'passed', duration: 10 }] }],
  })
  const spec = passed('W01 admission')
  const others = scheduled('webapp').filter(row => row.id !== 'W01').map(row => passed(row.id))
  const run = (specs: typeof spec[]) => verifyReport({ suites: [{ specs, suites: [{ specs: others }] }], errors: [] }, 'webapp')
  expect(run([spec])).toHaveLength(others.length + 1)
  const first = spec.tests[0]!
  const checkpoints = first.annotations
  first.annotations = []
  expect(() => run([spec])).toThrow('Missing assertion checkpoint W01')
  first.annotations = checkpoints
  expect(() => run([])).toThrow()
  expect(() => run([spec, spec])).toThrow()
  spec.tests[0]!.results[0]!.status = 'skipped'
  expect(() => run([spec])).toThrow()
  spec.tests[0]!.results.push({ status: 'passed', duration: 5 })
  expect(() => run([spec])).toThrow()
})

test('the complete initial catalog is mandatory and every registered journey is scheduled', () => {
  const rows = scheduled()
  expect(rows.length).toBeGreaterThanOrEqual(35)
  const required = rows.find(row => row.id === 'W19')!
  expect(() => validateJourneys(rows.filter(row => row !== required))).toThrow('Missing required journey W19')
  expect(() => validateJourneys([...rows, required])).toThrow('Invalid journey')
  expect(() => validateJourneys(rows.map(row => row === required ? { ...row, suite: 'webadmin' } : row))).toThrow('Invalid journey')
  expect(() => validateJourneys(rows.map(row => row === required ? { ...row, behavior: '' } : row))).toThrow('Invalid journey')
})

test('all registered assertion checkpoints have a unique source and an owner', () => {
  const declared = new Set(scheduled().flatMap(row => requiredCheckpoints(row.id)))
  const root = resolve(import.meta.dir, '..')
  const markers = [...new Bun.Glob('{fixtures,journeys}/**/*.ts').scanSync({ cwd: root })].flatMap((file) => {
    const source = readFileSync(resolve(root, file), 'utf8')
    return [...source.matchAll(/\bcheckpoint\('([^']+)'\)/g)].map(match => match[1])
  })
  expect(markers.sort()).toEqual([...declared].sort())
})

test('each visual group must compare its exact approved images once', () => {
  const specs = [...visualMatrix()].map(([title, names]) => ({
    title,
    tests: [{
      projectName: 'visual', status: 'expected', expectedStatus: 'passed',
      results: [{ status: 'passed', duration: 2 }],
      annotations: names.map(description => ({ type: 'comparison', description })),
    }],
  }))
  const run = () => verifyVisualReport({ suites: [{ specs }], errors: [] })
  expect(specs).toHaveLength(132)
  expect(new Set(run()).size).toBe(420)
  const first = specs[0]!
  const images = first.tests[0]!.annotations
  const image = images.pop()!
  expect(run).toThrow('Missing screenshots')
  images.push({ ...image, type: 'capture' })
  expect(run).toThrow('Invalid visual evidence')
  images.pop()
  images.push(image, image)
  expect(run).toThrow('Invalid visual evidence')
  images.pop()
  specs.push(first)
  expect(run).toThrow('duplicate visual test')
  specs.pop()
  specs.pop()
  expect(run).toThrow('Missing visual tests')
})

test('every provisioned action excluded by the matrix has a specific executable owner', async () => {
  const rows = await inventory()
  const actions = rows.filter(row => row.replacement.startsWith('provisioned/web.'))
  expect(actions).toHaveLength(391)
  const redirects = rows.filter(row => row.layer === 'unit')
  expect(new Set(redirects.map(row => row.replacement)).size).toBe(24)
  expect(redirects.every(row => row.replacement.startsWith('tests/unit/legacy-redirects.test.ts#/'))).toBe(true)
  expect(rows.filter(row => row.layer === 'integration').map(row => row.replacement).sort()).toEqual([
    'W01/invite-landing', 'W01/session-ended', 'W02/onboarding-resumed',
  ])
})
