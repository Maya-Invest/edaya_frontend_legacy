import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkClient } from './client'
import { invalidateQualification } from './qualification'
import { root, run } from './runtime'

export async function contracts() {
  checkClient()
  await run(['bun', 'test', '--isolate', './packages/web-api/src', './packages/web-auth/src/transport.test.ts', './apps/webadmin/src/lib/api/platform-transport.test.ts', './tooling/mock-api/tests', './tooling/integration-tests/contracts'])
  await run(['bun', 'test', '--isolate', './tests/lib/api/browser-transport.test.ts', './tests/lib/private-image-fetch.test.ts', './tests/lib/api/mutations/execute-mutation.test.ts'], { cwd: resolve(root, 'apps/webapp') })
}

export async function browserTests(suite?: string) {
  invalidateQualification()
  rmSync(resolve(root, '.ci-evidence/stages/integration.json'), { force: true })
  checkClient()
  if (process.env.CI && (process.env.EDAYA_BROWSER_BUILD || process.env.EDAYA_CAPTURE_REFERENCE))
    throw new Error('CI browser tests must use freshly built frontend artifacts')
  await run(['bun', '--no-env-file', 'tooling/integration-tests/run.ts', ...(suite ? [suite] : [])], { timeout: 15 * 60000 })
}
