import process from 'node:process'
import { resolve } from 'node:path'

const baseline = process.env.EDAYA_PERF_BASELINE
const candidate = process.env.EDAYA_PERF_BUILD
const out = process.env.EDAYA_PERF_OUT
if (!baseline || !candidate || !out?.endsWith('.json'))
  throw new Error('Supply baseline and candidate production builds and a JSON output path')
const runner = resolve(import.meta.dir, 'performance.ts')
const sqlPair = process.env.EDAYA_PERF_SQL_PAIR === '1'
if (sqlPair && baseline !== candidate)
  throw new Error('SQL comparisons must use the same production build')
const workflows = (process.env.EDAYA_PERF_ROUTES ?? '/school/students,/school/students/ci-s1,/school/staff/ci-st3?q=nonexistent,/school/guardians/ci-g1?q=nonexistent,/classes/ci-6b/attendance').split(',')
const rows: { route: string, state: string, variant: string, ms: number, business: number, responseBytes: number }[] = []
const runs = Number(process.env.EDAYA_PERF_RUNS ?? 10)
if (!Number.isInteger(runs) || runs < 1)
  throw new Error('Expected a positive run count')
let failures = 0
for (const route of workflows) {
  for (let i = 0; i < runs; i++) {
    let failed = false
    const variants = ['baseline', 'candidate']
    for (const variant of i % 2 ? variants.reverse() : variants) {
      if (sqlPair) {
        const port = Number(process.env.EDAYA_PERF_PORT ?? 19871)
        const selected = await fetch(`http://127.0.0.1:${port + 1}/__variant`, { method: 'POST', body: variant })
        if (!selected.ok)
          throw new Error('Could not select SQL implementation')
      }
      const filename = out + '.sample'
      const child = Bun.spawn(['bun', runner], {
        stdout: 'inherit', stderr: 'inherit',
        env: {
          ...process.env, EDAYA_PERF_BUDGETS: variant === 'candidate' ? '1' : '0', EDAYA_PERF_WORKSPACES: '1', EDAYA_PERF_RUNS: '1', EDAYA_PERF_PROFILES: 'delay',
          EDAYA_PERF_ROUTES: route, EDAYA_PERF_BUILD: variant === 'baseline' ? baseline : candidate,
          EDAYA_PERF_OUT: filename,
        },
      })
      if (await child.exited !== 0) {
        failures++
        failed = true
        break
      }
      for (const row of await Bun.file(filename).json())
        rows.push({ ...row, variant })
      await Bun.write(out, JSON.stringify(rows, null, 2))
    }
    if (failed)
      break
  }
}
function summarize(route: string, state: string, variant: string) {
  const group = rows.filter(row => row.route === route && row.state === state && row.variant === variant)
  const times = group.map(row => row.ms).sort((a, b) => a - b)
  const percentile = (q: number) => times[Math.ceil(q * times.length) - 1] ?? 0
  const bytes = group.map(row => row.responseBytes).sort((a, b) => a - b)
  return { n: times.length, bytes: bytes[Math.floor(bytes.length / 2)], median: ((times[Math.floor((times.length - 1) / 2)] ?? 0) + (times[Math.floor(times.length / 2)] ?? 0)) / 2, p75: percentile(0.75), p95: percentile(0.95), min: Math.min(...group.map(row => row.business)), max: Math.max(...group.map(row => row.business)) }
}
const report = workflows.flatMap(route => ['cold', 'warm'].map((state) => {
  const before = summarize(route, state, 'baseline')
  const after = summarize(route, state, 'candidate')
  const passed = runs >= 10 && before.n === runs && after.n === runs && (sqlPair ? after.max <= before.max : after.max < before.min) && after.median <= before.median && after.p95 <= 1.1 * before.p95
  return { route, state, before, after, passed }
}))
await Bun.write(out.replace(/\.json$/, '-report.json'), JSON.stringify(report, null, 2))
console.table(report)
if (failures || (process.env.EDAYA_PERF_TIMING_GATE === '1' && report.some(row => !row.passed)))
  process.exitCode = 1
