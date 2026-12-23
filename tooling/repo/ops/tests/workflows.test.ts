import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, test } from 'bun:test'
import { root } from '../runtime'

// GitHub expressions below are literal YAML values.
/* eslint-disable no-template-curly-in-string */
const workflow = (name: string) => Bun.YAML.parse(readFileSync(resolve(root, '.github/workflows', name), 'utf8')) as Record<string, any>
const preparation = 'preparation'
const entries = ['branch_check.yml', 'pr_validation.yml', 'deploy.yml']
const mandatory = [preparation, 'quality', 'unit', 'build', 'integration']

test('integration reserves hosted runner capacity before setup and retains diagnostics after failure', () => {
  const job = workflow('_integration_test.yml').jobs.integration
  const steps = job.steps as Record<string, any>[]
  const prepare = steps.findIndex(step => step.run === 'bash tooling/repo/ci/integration-disk.sh prepare')
  const setup = steps.findIndex(step => step.uses === './.github/actions/setup')
  const browser = steps.findIndex(step => step.run === 'bun run repo test qualification')
  const report = steps.findIndex(step => step.run === 'bash tooling/repo/ci/integration-disk.sh report')
  const upload = steps.findIndex(step => step.with?.path === '.ci-evidence/')
  expect(job['runs-on']).toBe('ubuntu-24.04')
  expect(prepare).toBeGreaterThan(0)
  expect(prepare).toBeLessThan(setup)
  expect(report).toBeGreaterThan(browser)
  expect(report).toBeLessThan(upload)
  expect(steps[report]!.if).toBe('always()')
  expect(steps[upload]!.if).toBe('always()')
  for (const index of [prepare, report])
    expect(steps[index]!.env.RUNNER_KIND).toBe('${{ runner.environment }}')
})

// These routing expressions use the common GitHub/JavaScript subset: property
// access, string equality, &&, || and format. Evaluate the actual YAML values.
function render(value: string | boolean, github: Record<string, any>, inputs: Record<string, any> = {}): string {
  return String(value).replace(/\$\{\{([\s\S]*?)\}\}/g, (_, expression: string) => String(runInNewContext(expression, {
    github,
    inputs,
    format: (pattern: string, ...values: unknown[]) => pattern.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)])),
  })))
}
function shell(script: string, env: Record<string, string>): number {
  return Bun.spawnSync(['bash', '-e', '-c', script], { env: { ...process.env, ...env }, stdout: 'pipe', stderr: 'pipe' }).exitCode
}

test('entry workflows contain only reusable callers and every reusable workflow is reachable', () => {
  const files = readdirSync(resolve(root, '.github/workflows')).filter(name => name.endsWith('.yml'))
  expect(files.filter(name => !name.startsWith('_')).sort()).toEqual([...entries].sort())
  const reached = new Set<string>()
  function visit(name: string): void {
    if (reached.has(name))
      return
    reached.add(name)
    const definition = workflow(name)
    for (const job of Object.values(definition.jobs) as any[]) {
      if (entries.includes(name)) {
        expect(Object.keys(job).every(key => ['uses', 'needs', 'if', 'with', 'secrets'].includes(key))).toBe(true)
        expect(job.uses).toMatch(/^\.\/\.github\/workflows\/_/)
      }
      if (job.uses?.startsWith('./.github/workflows/')) {
        const called = job.uses.split('/').at(-1)
        expect(existsSync(resolve(root, '.github/workflows', called))).toBe(true)
        expect(workflow(called).on.workflow_call).toBeDefined()
        visit(called)
      }
    }
  }
  for (const entry of entries) {
    // The branch workflow kept its published name when its file was renamed.
    const expectedName = entry === 'branch_check.yml' ? 'branche_check' : entry.replace('.yml', '')
    expect(workflow(entry).name).toBe(expectedName)
    visit(entry)
  }
  expect([...reached].sort()).toEqual(files.sort())
})

test('branch checks prepare immutable inputs then run only parallel quality and unit jobs', () => {
  const branch = workflow('branch_check.yml')
  expect(branch.on.push['branches-ignore']).toEqual(['main', 'staging'])
  expect(Object.keys(branch.jobs)).toEqual([preparation, 'quality', 'unit'])
  expect(branch.concurrency['cancel-in-progress']).toBe(true)
  expect(render(branch.concurrency.group, { ref: 'refs/heads/feature' })).toBe('branch-refs/heads/feature')
  expect(branch.jobs[preparation].uses).toBe('./.github/workflows/_prepare.yml')
  expect(branch.jobs[preparation].with.release_mode).toBeUndefined()
  for (const name of ['quality', 'unit']) {
    expect(branch.jobs[name].needs).toBe(preparation)
    expect(branch.jobs[name].with.target).toBe('staging')
  }
})

test('validation and release expose the complete graph and immutable identities', () => {
  for (const name of ['pr_validation.yml', 'deploy.yml']) {
    const jobs = workflow(name).jobs
    for (const stage of ['quality', 'unit', 'build', 'integration']) {
      expect(jobs[stage].needs).toBe(preparation)
      expect(jobs[stage].if).toBeUndefined()
    }
    expect(jobs.qualification.needs).toEqual(mandatory)
    expect(jobs.qualification.if).toBe('always()')
    expect(jobs.qualification.uses).toBe('./.github/workflows/_finalize.yml')
    expect(jobs.qualification.with.job_results).toBe('${{ toJSON(needs) }}')
    for (const stage of ['quality', 'unit', 'build', 'integration', 'qualification']) {
      const sourceKey = stage === 'qualification' ? 'source_sha' : 'source_ref'
      expect(jobs[stage].with[sourceKey]).toBe(`\${{ needs.${preparation}.outputs.source_sha }}`)
    }
  }
  const prepare = workflow('_prepare.yml')
  expect(prepare.on.workflow_call.outputs.source_sha.value).toBe(`\${{ jobs.${preparation}.outputs.source_sha }}`)
  const checkout = prepare.jobs[preparation].steps.find((step: any) => step.uses?.startsWith('actions/checkout@'))
  expect(checkout.with.ref).toBe('${{ inputs.source_ref }}')
  expect(prepare.jobs[preparation].steps.find((step: any) => step.id === 'source').run).toContain('git rev-parse HEAD')
})

test('PR and manual validation preserve source selection, defaults and independent cancellation', () => {
  const validation = workflow('pr_validation.yml')
  expect(validation.on.pull_request.branches).toEqual(['main', 'staging'])
  expect(validation.on.workflow_dispatch.inputs.target).toMatchObject({ default: 'staging', options: ['staging', 'production'] })
  expect(validation.on.workflow_dispatch.inputs.source_ref.default).toBe('')
  expect(Object.keys(validation.jobs)).toEqual([...mandatory, 'qualification'])
  expect(validation.concurrency['cancel-in-progress']).toBe(true)
  for (const [base, target] of [['main', 'production'], ['staging', 'staging']]) {
    const github = { event_name: 'pull_request', base_ref: base, sha: 'merge-sha', event: { pull_request: { number: 42, base: { sha: 'base-sha' } } } }
    for (const job of Object.values(validation.jobs) as any[])
      expect(render(job.with.target, github)).toBe(target!)
    expect(render(validation.jobs[preparation].with.source_ref, github)).toBe('merge-sha')
    expect(validation.jobs.integration.with.release_mode).toBeUndefined()
    expect(render(validation.concurrency.group, github)).toBe('pr-42')
  }
  for (const target of ['staging', 'production']) {
    for (const source_ref of ['', 'override-sha']) {
      const github = { event_name: 'workflow_dispatch', ref: 'refs/heads/feature', sha: 'workflow-sha', event: { pull_request: { base: {} } } }
      const inputs = { target, source_ref }
      for (const job of Object.values(validation.jobs) as any[])
        expect(render(job.with.target, github, inputs)).toBe(target)
      expect(render(validation.jobs[preparation].with.source_ref, github, inputs)).toBe(source_ref || 'workflow-sha')
      expect(validation.jobs.integration.with.release_mode).toBeUndefined()
      expect(render(validation.concurrency.group, github, inputs)).toBe(`validation-refs/heads/feature-${target}`)
    }
  }
})

test('deploy derives its target and serial lock from the workflow branch, independent of source overrides', () => {
  const deploy = workflow('deploy.yml')
  expect(deploy.on.push.branches).toEqual(['main', 'staging'])
  expect(deploy.on.workflow_dispatch.inputs.publish.default).toBe(false)
  expect(deploy.jobs[preparation].with.release_mode).toBe(true)
  expect(deploy.concurrency['cancel-in-progress']).toBe(false)
  for (const [branch, target] of [['main', 'production'], ['staging', 'staging']]) {
    for (const event_name of ['push', 'workflow_dispatch']) {
      for (const source_ref of ['', 'other-branch-or-sha']) {
        const github = { event_name, ref_name: branch, sha: 'workflow-sha' }
        const inputs = { source_ref }
        for (const job of Object.values(deploy.jobs) as any[])
          expect(render(job.with.target, github, inputs)).toBe(target!)
        expect(render(deploy.jobs[preparation].with.source_ref, github, inputs)).toBe('workflow-sha')
        expect(render(deploy.concurrency.group, github, inputs)).toBe(`deploy-${target}`)
      }
    }
  }
})

test('release guard rejects invalid workflow branches, tags and mismatched targets before checkout', () => {
  const prepare = workflow('_prepare.yml')
  expect(prepare.on.workflow_call.inputs.release_mode.default).toBe(false)
  const gate = prepare.jobs[preparation].steps[0]
  expect(gate.name).toBe('Validate release destination')
  expect(gate.env).toEqual({ RELEASE_MODE: '${{ inputs.release_mode }}', REF_TYPE: '${{ github.ref_type }}', REF_NAME: '${{ github.ref_name }}', TARGET: '${{ inputs.target }}' })
  for (const REF_TYPE of ['branch', 'tag']) {
    for (const REF_NAME of ['main', 'staging', 'feature', 'v1']) {
      for (const TARGET of ['production', 'staging']) {
        const valid = REF_TYPE === 'branch' && ((REF_NAME === 'main' && TARGET === 'production') || (REF_NAME === 'staging' && TARGET === 'staging'))
        expect(shell(gate.run, { RELEASE_MODE: 'true', REF_TYPE, REF_NAME, TARGET })).toBe(valid ? 0 : 1)
        expect(shell(gate.run, { RELEASE_MODE: 'false', REF_TYPE, REF_NAME, TARGET })).toBe(0)
      }
    }
  }
})

test('finalization rejects missing, failed, skipped, cancelled or malformed prerequisites before checkout', () => {
  const finalize = workflow('_finalize.yml').jobs.qualification
  expect(finalize.name).toBe('Full validation')
  const gate = finalize.steps[0]
  expect(gate.name).toBe('Require every task to succeed')
  expect(gate.env.RESULTS).toBe('${{ inputs.job_results }}')
  const results = Object.fromEntries(mandatory.map(name => [name, { result: 'success' }]))
  expect(shell(gate.run, { RESULTS: JSON.stringify(results) })).toBe(0)
  for (const name of mandatory) {
    for (const result of ['failure', 'cancelled', 'skipped', '', null])
      expect(shell(gate.run, { RESULTS: JSON.stringify({ ...results, [name]: { result } }) })).not.toBe(0)
    const missing = { ...results }
    delete missing[name]
    expect(shell(gate.run, { RESULTS: JSON.stringify(missing) })).not.toBe(0)
  }
  for (const RESULTS of ['{}', '[]', 'null', '', 'not JSON'])
    expect(shell(gate.run, { RESULTS })).not.toBe(0)
  expect(finalize.steps[1].with.ref).toBe('${{ inputs.source_sha }}')
  expect(finalize.steps.at(-1).uses).toBe('./.github/actions/finalize')
})

const action = (name: string) => Bun.YAML.parse(readFileSync(resolve(root, '.github/actions', name, 'action.yml'), 'utf8')) as Record<string, any>

test('artifact setup freezes dependencies while finalization only joins results', () => {
  const setup = action('setup').runs.steps
  expect(setup.find((step: any) => step.uses?.startsWith('actions/download-artifact@')).with.name).toBe('prepared-${{ github.run_id }}-${{ github.run_attempt }}')
  const setupCommands = setup.map((step: any) => step.run ?? '').join('\n')
  expect(setupCommands).toContain('ci restore-inputs')
  expect(setupCommands).toContain('bun install --frozen-lockfile --ignore-scripts --force')
  expect(setupCommands).toContain('check client')
  expect(setupCommands).not.toContain('generate dependencies')
  const finalize = action('finalize').runs.steps
  const commands = finalize.map((step: any) => step.run ?? '').join('\n')
  expect(commands).toContain('ci finalize')
  expect(commands).not.toMatch(/ci qualify|ci build|generate client|test integration/)
  const uploads = finalize.filter((step: any) => step.uses?.startsWith('actions/upload-artifact@'))
  expect(uploads).toHaveLength(2)
  const validation = uploads.find((step: any) => step.with.name.startsWith('validation-'))
  expect(validation.if).toBe('inputs.release_mode != \'true\'')
  expect(validation.with.path).toBe('.ci-evidence/validation.json')
  const artifact = uploads.find((step: any) => step.with.name.startsWith('qualified-'))
  expect(artifact.if).toBe('inputs.release_mode == \'true\'')
  expect(workflow('deploy.yml').jobs.qualification.with.release_mode).toBe(true)
  expect(workflow('pr_validation.yml').jobs.qualification.with.release_mode).toBeUndefined()
  expect(workflow('_finalize.yml').on.workflow_call.inputs.release_mode.default).toBe(false)
  expect(workflow('_finalize.yml').jobs.qualification.steps.at(-1).with.release_mode).toBe('${{ inputs.release_mode }}')
  const browser = finalize.findIndex((step: any) => step.with?.name === 'frontend-journeys-${{ github.run_id }}-${{ github.run_attempt }}')
  expect(JSON.stringify(finalize)).not.toMatch(/frontend-visual|with-visual|test visual/)
  expect(finalize.find((step: any) => step.run?.includes('ci validate')).if).toBe('inputs.release_mode != \'true\'')
  expect(finalize.find((step: any) => step.run?.includes('ci finalize')).if).toBe('inputs.release_mode == \'true\'')
  expect(finalize.find((step: any) => step.with?.name?.startsWith('browser-results-')).if).toBe('inputs.release_mode == \'true\'')
  expect(browser).toBeGreaterThan(-1)
  for (const command of ['ci validate', 'ci finalize'])
    expect(browser).toBeLessThan(finalize.findIndex((step: any) => step.run?.includes(command)))
  expect(artifact.with.name).toBe('qualified-${{ github.run_id }}-${{ github.run_attempt }}')
  expect(artifact.with.path).toContain('apps/webapp/build/')
  expect(artifact.with.path).toContain('apps/webadmin/build/')
  const turbo = JSON.parse(readFileSync(resolve(root, 'turbo.json'), 'utf8'))
  expect(turbo.tasks.test.dependsOn ?? []).toEqual([])
  const unit = workflow('_unit_test.yml').jobs.unit.steps.filter((step: any) => step.run)
  expect(unit).toHaveLength(1)
  expect(unit[0].run).toBe('bun run repo test unit')
})

test('development matches backend source branches, while manual validation and releases never fall back', () => {
  const branch = workflow('branch_check.yml').jobs.preparation.with
  expect(branch.backend_ref).toBe('${{ github.ref_name }}')
  expect(branch.match_backend_branch).toBe(true)
  const validation = workflow('pr_validation.yml')
  expect(validation.on.workflow_dispatch.inputs.backend_ref.default).toBe('')
  const pr = validation.jobs.preparation.with
  expect(render(pr.backend_ref, { event_name: 'pull_request', head_ref: 'feature' })).toBe('feature')
  expect(render(pr.match_backend_branch, { event_name: 'pull_request' })).toBe('true')
  for (const backend_ref of ['', 'exact-backend-sha']) {
    expect(render(pr.backend_ref, { event_name: 'workflow_dispatch' }, { backend_ref })).toBe(backend_ref)
    expect(render(pr.match_backend_branch, { event_name: 'workflow_dispatch' }, { backend_ref })).toBe('false')
  }
  expect(workflow('deploy.yml').jobs.preparation.with.backend_ref).toBeUndefined()
  expect(workflow('deploy.yml').jobs.preparation.with.match_backend_branch).toBeUndefined()
  const prepare = workflow('_prepare.yml')
  expect(prepare.on.workflow_call.inputs.match_backend_branch.default).toBe(false)
  expect(prepare.on.workflow_call.inputs.backend_ref.default).toBe('')
  expect(prepare.on.workflow_call.outputs.backend_sha.value).toBe('${{ jobs.preparation.outputs.backend_sha }}')
  const steps = prepare.jobs.preparation.steps
  expect(steps.find((step: any) => step.name === 'Checkout backend input').with.ref).toBe('${{ steps.backend-input.outputs.commit }}')
  expect(steps.findIndex((step: any) => step.id === 'client-cache')).toBeLessThan(steps.findIndex((step: any) => step.uses?.startsWith('actions/cache@')))
  expect(steps.find((step: any) => step.name === 'Upload frozen inputs').with.name).toBe('prepared-${{ github.run_id }}-${{ github.run_attempt }}')
})

test('all stages share immutable inputs and only deployment receives publication credentials', () => {
  for (const entry of entries) {
    const jobs = workflow(entry).jobs
    for (const [name, job] of Object.entries(jobs) as [string, any][]) {
      if (name === 'preparation' || (entry === 'deploy.yml' && name === 'integration')) {
        expect(job.secrets).toEqual({ BACKEND_CHECKOUT_TOKEN: '${{ secrets.BACKEND_CHECKOUT_TOKEN }}' })
      }
      else if (entry === 'deploy.yml' && name === 'deploy') {
        expect(job.secrets).toEqual({
          CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
          EDAYA_WEB_APPROVAL: '${{ secrets.EDAYA_WEB_APPROVAL }}',
        })
      }
      else {
        expect(job.secrets).toBeUndefined()
      }
      if (['quality', 'unit', 'build', 'integration', 'qualification'].includes(name))
        expect(job.with.backend_sha).toBe('${{ needs.preparation.outputs.backend_sha }}')
    }
  }
  for (const name of ['_quality_check.yml', '_unit_test.yml', '_build.yml', '_integration_test.yml']) {
    const stage = Object.values(workflow(name).jobs)[0] as any
    expect(stage.steps.some((step: any) => step.uses === './.github/actions/setup')).toBe(true)
    expect(stage.steps.some((step: any) => step.run?.includes('generate client'))).toBe(false)
    if (name !== '_integration_test.yml')
      expect(JSON.stringify(stage)).not.toContain('BACKEND_CHECKOUT_TOKEN')
  }
})

test('deployment requires successful qualification and explicit dispatch, restores exact artifacts and preserves environment protection', () => {
  const deploy = workflow('deploy.yml').jobs.deploy
  expect(deploy.needs).toEqual(['preparation', 'qualification'])
  for (const event_name of ['push', 'workflow_dispatch', 'pull_request']) {
    for (const run_attempt of ['1', '2']) {
      for (const publish of [true, false]) {
        expect(runInNewContext(deploy.if, { github: { event_name, run_attempt }, inputs: { publish } }))
          .toBe(event_name === 'workflow_dispatch' && run_attempt === '1' && publish)
      }
    }
  }
  expect(deploy.uses).toBe('./.github/workflows/_deploy.yml')
  const publisher = workflow('_deploy.yml')
  expect(publisher.on.workflow_call.secrets.EDAYA_WEB_APPROVAL).toBeDefined()
  const deployment = publisher.jobs.deploy
  for (const key of ['source_sha', 'backend_sha']) {
    expect(deploy.with[key]).toBe(`\${{ needs.preparation.outputs.${key} }}`)
    expect(deployment.env[`CI_${key.toUpperCase()}`]).toBe(`\${{ inputs.${key} }}`)
  }
  expect(deployment.environment).toBe('${{ inputs.target }}')
  const publish = deployment.steps.find((step: any) => step.run === 'bun run repo ci deploy "$TARGET"')
  expect(publish.env.EDAYA_WEB_APPROVAL).toBe('${{ secrets.EDAYA_WEB_APPROVAL }}')
  expect(publish.env.CLOUDFLARE_API_TOKEN).toBe('${{ secrets.CLOUDFLARE_API_TOKEN }}')
  const commands = deployment.steps.map((step: any) => step.run ?? '').join('\n')
  expect(commands).toContain('restore.ts')
  expect(commands).not.toMatch(/generate client|ci build|ci qualify|test integration/)
  expect(JSON.stringify(deployment)).not.toContain('edaya_backend')
})

test('the mock job uses the prepared client without backend checkout or release evidence', () => {
  const job = workflow('_integration_test.yml').jobs.frontend
  expect(job.steps.some((step: any) => step.run === 'bun run repo test integration')).toBe(true)
  expect(JSON.stringify(job)).not.toMatch(/BACKEND_CHECKOUT_TOKEN|edaya_backend|stages\/integration|test qualification/)
})

test('both browser jobs share Chromium setup after restoring the frozen dependencies', () => {
  const jobs = workflow('_integration_test.yml').jobs
  for (const [name, command] of [['frontend', 'integration'], ['integration', 'qualification']] as const) {
    const steps = jobs[name].steps as Record<string, any>[]
    const setup = steps.findIndex(step => step.uses === './.github/actions/setup')
    const browsers = steps.filter(step => step.uses === './.github/actions/setup-chromium')
    expect(browsers).toHaveLength(1)
    expect(browsers[0]!.if).toBeUndefined()
    const install = steps.indexOf(browsers[0]!)
    expect(setup).toBeGreaterThanOrEqual(0)
    expect(install).toBeGreaterThan(setup)
    expect(install).toBeLessThan(steps.findIndex(step => step.run === `bun run repo test ${command}`))
    expect(steps.some(step => step.run?.includes('playwright install'))).toBe(false)
  }
})

test('Chromium cache is scoped to the installed version and never skips host dependencies or browser checks', () => {
  const [deps, cache, browser] = action('setup-chromium').runs.steps
  expect(deps.run).toContain('require(\'playwright/package.json\').version')
  expect(deps.run).toContain('PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright')
  expect(deps.run).toContain('playwright install-deps chromium')
  expect(cache.uses).toMatch(/^actions\/cache@[a-f0-9]{40}$/)
  expect(cache.with.path).toBe('~/.cache/ms-playwright')
  expect(cache.with.key).toBe('${{ runner.os }}-${{ runner.arch }}-playwright-chromium-v1-${{ steps.playwright.outputs.version }}')
  expect(cache.with['restore-keys']).toBeUndefined()
  for (const step of [deps, browser]) {
    expect(step.if).toBeUndefined()
    expect(step['working-directory']).toBe('tooling/integration-tests')
  }
  expect(browser.run).toContain('playwright install chromium')
  expect(browser.env.CACHE_RESULT).toContain('steps.chromium.outputs.cache-hit')
  expect(browser.run).toContain('$GITHUB_STEP_SUMMARY')
})

test('frontend journeys are mandatory and screenshot comparisons stay local', () => {
  const validation = workflow('pr_validation.yml').jobs.integration
  expect(validation.secrets).toBeUndefined()
  expect(validation.with.release_mode).toBeUndefined()
  const definition = workflow('_integration_test.yml')
  expect(definition.on.workflow_call.inputs.release_mode.default).toBe(false)
  expect(definition.on.workflow_call.secrets.BACKEND_CHECKOUT_TOKEN.required).toBe(false)
  expect(definition.jobs.visual).toBeUndefined()
  expect(JSON.stringify(definition.jobs)).not.toMatch(/test visual|frontend-visual|EDAYA_VISUAL_RUNNER/)
  expect(definition.jobs.frontend.if).toBeUndefined()
  expect(JSON.stringify(definition.jobs.frontend)).not.toMatch(/EDAYA_CAPTURE_REFERENCE|EDAYA_BROWSER_BUILD/)
})

test('frontend automation only reads Rust as an external EDaya repository', () => {
  const github = resolve(root, '.github')
  for (const file of readdirSync(github, { recursive: true, encoding: 'utf8' })) {
    if (/\.(?:ya?ml|m?js|ts|sh)$/.test(file))
      expect(readFileSync(resolve(github, file), 'utf8'), file).not.toMatch(/Maya-Invest\/edaya_backend[_-]|staff-client|rust_sha|edaya_mobile|MOBILE_CHECKOUT_TOKEN|\.ci\/mobile/i)
  }
})

test('the generator and release Worker share one immutable Rust checkout revision', () => {
  const deploy = workflow('deploy.yml').jobs
  const prep = workflow('_prepare.yml')
  const sources = prep.jobs.preparation.steps.filter((step: any) => step.with?.repository)
  expect(sources.map((step: any) => step.with.repository)).toEqual(['Maya-Invest/edaya_backend'])
  for (const job of [deploy.integration, deploy.qualification]) {
    expect(job.with.release_mode).toBe(true)
    expect(job.with.backend_sha).toBe('${{ needs.preparation.outputs.backend_sha }}')
  }
  const job = workflow('_integration_test.yml').jobs.integration
  expect(job.if).toBe('inputs.release_mode')
  expect(job.env.CI_BACKEND_SHA).toBe('${{ inputs.backend_sha }}')
  const installer = job.steps.findIndex((step: any) => step['working-directory'] === '.ci/edaya_backend_rust/tooling/cloudflare')
  expect(job.steps[installer - 1].with['bun-version']).toBe('1.4.4')
  expect(job.steps[installer].run).toContain('bun install --frozen-lockfile')
  expect(job.steps[installer + 1].uses).toBe('./.github/actions/setup')
  expect(action('setup').runs.steps.find((step: any) => step.uses?.startsWith('oven-sh/setup-bun@')).with['bun-version']).toBe('1.3.14')
  const checkout = job.steps.find((step: any) => step.with?.repository)
  expect(checkout.with.repository).toBe('Maya-Invest/edaya_backend')
  expect(checkout.with.ref).toBe(job.env.CI_BACKEND_SHA)
  expect(workflow('_finalize.yml').jobs.qualification.env.CI_BACKEND_SHA).toBe(job.env.CI_BACKEND_SHA)
  expect(job.steps.find((step: any) => step.with?.name?.startsWith('browser-results-')).with.path).toContain('rust-performance.json')
  expect(JSON.stringify(job)).not.toContain('performance.integration.test.ts')
})

test('release preparation and fixture installation verify the canonical Rust checkout before use', () => {
  const prep = workflow('_prepare.yml').jobs.preparation.steps
  const steps = workflow('_integration_test.yml').jobs.integration.steps
  expect(prep.find((step: any) => step.id === 'backend-input').env.RELEASE_MODE).toBe('${{ inputs.release_mode }}')
  for (const commands of [prep, steps]) {
    const checkout = commands.findIndex((step: any) => step.with?.repository)
    expect(commands[checkout + 1].run).toContain('bash tooling/repo/ci/check-rust.sh')
  }
})
