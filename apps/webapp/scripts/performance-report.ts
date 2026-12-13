import process from 'node:process'

// Render a local Markdown dashboard from Chromium measurements or exported Worker JSONL.
// No browser URLs or request payloads are included in output.
type Metric = Record<string, unknown>
const routes = new Map([
  ['/', 'root'], ['/dashboard', 'dashboard'], ['/classes/ci-6a/timetable', 'timetable'],
  ['/school/teachers', 'teachers'], ['/school/guardians', 'guardians'],
  ['/school/students', 'students'], ['/school/staff', 'staff'],
])
const budgets: Record<string, number> = {
  dashboard: 1500, root: 1500, students: 1480, guardians: 1800, staff: 1800, teachers: 1800, timetable: 2500,
}
const fields = ['durationMs', 'sessionMs', 'authorizationMs', 'academicMs', 'requests', 'options', 'search', 'js', 'fonts', 'cls', 'sqlCount', 'sqlMs', 'connectionMs', 'advisoryLockMs', 'usageMs']

function group(rows: Metric[]) {
  const groups = new Map<string, number[]>()
  for (const row of rows) {
    const lab = !row.event
    if (!lab && row.event !== 'performance.navigation' && row.event !== 'performance.api')
      continue
    const route = lab ? routes.get(String(row.route)) : String(row.route)
    if (!route)
      continue
    const label = lab ? [row.profile, row.state, route] : [row.event, route, row.release, row.region, row.device, row.status]
    const values: Metric = { ...row, durationMs: row.durationMs ?? row.ms, requests: row.requests ?? row.calls }
    for (const field of fields) {
      const value = values[field]
      if (typeof value !== 'number' || !Number.isFinite(value))
        continue
      if (field === 'search' && (!value || row.state !== 'warm'))
        continue
      const key = [...label, field].filter(Boolean).join(' ').replace(/[^\w. /:-]/g, '')
      const bucket = groups.get(key) ?? []
      bucket.push(value)
      groups.set(key, bucket)
    }
  }
  for (const values of groups.values()) values.sort((a, b) => a - b)
  return groups
}

function percentile(sorted: number[], fraction: number) {
  const index = (sorted.length - 1) * fraction
  const a = sorted[Math.floor(index)]!
  const b = sorted[Math.ceil(index)]!
  return Number((a + (b - a) * (index % 1)).toFixed(3))
}

async function read(path?: string) {
  if (!path)
    return group([])
  const raw = (await Bun.file(path).text()).trim()
  let data
  try {
    data = JSON.parse(raw)
  }
  catch {
    data = raw.split('\n').filter(Boolean).map(line => JSON.parse(line))
  }
  if (Array.isArray(data.cold)) {
    return group(data.cold.map((item: Metric) => ({
      ...item, state: 'cold', profile: item.delayMs === 100 ? 'delay' : 'local', ms: item.readyMs, js: item.jsGzipBytes,
    })))
  }
  return group(Array.isArray(data) ? data : [data])
}

const [source, baseline] = process.argv.slice(2)
if (!source)
  throw new Error('Supply the current samples and optionally the baseline samples')
const current = await read(source)
const previous = await read(baseline)
const report = [
  '# EDaya performance',
  '',
  'Durations are in milliseconds. Transfer sizes are compressed bytes. Percentiles use linear interpolation. Timing budgets apply to cold median content with the 100 ms delay.',
  '',
  '| Workflow and metric | Samples | p50 | p75 | p95 | Prior p50 | Prior p95 | Target p50 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
]
for (const [label, values] of current) {
  const before = previous.get(label)
  const workflow = /^delay cold (\w+) durationMs$/.exec(label)?.[1]
  const target = workflow ? budgets[workflow] : undefined
  const cells = [label, values.length, percentile(values, 0.5), percentile(values, 0.75), percentile(values, 0.95),
    before && percentile(before, 0.5), before && percentile(before, 0.95), target]
  report.push('| ' + cells.map(cell => cell ?? '—').join(' | ') + ' |')
}
process.stdout.write(report.join('\n') + '\n')
