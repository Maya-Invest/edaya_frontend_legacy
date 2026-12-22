import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { BROWSER_SUITE_DIRECTORIES } from './browser-suites'
import { beginIntegrationEvidence } from './evidence'
import { invalidateQualification } from './qualification'
import { root } from './runtime'

export function selectedIntegrationSuite(args: string[]): string | undefined {
  if (!args.length)
    return undefined
  if (args.length !== 2 || args[0] !== '--suite' || !Object.hasOwn(BROWSER_SUITE_DIRECTORIES, args[1]!))
    throw new Error(`Expected --suite <id>; available: ${Object.keys(BROWSER_SUITE_DIRECTORIES).join(', ')}`)
  return args[1]
}

export function frontendBrowserTarget(name: 'integration' | 'smoke', args: string[]) {
  if (name === 'smoke') {
    if (args.length)
      throw new Error('Smoke does not accept a suite selection')
    return { runtime: 'rust', suite: 'webadmin' } as const
  }
  if (args.length === 0)
    return { runtime: 'mock', suite: undefined } as const
  if (args.length === 2 && args[0] === '--suite') {
    const suite = args[1]!
    if (['webapp', 'webadmin', 'cross-app'].includes(suite))
      return { runtime: 'mock', suite } as const
    if (suite === 'legacy-webadmin')
      return { runtime: 'rust', suite: 'webadmin' } as const
  }
  return { runtime: 'rust', suite: selectedIntegrationSuite(args) } as const
}

export function beginIntegrationAttempt(runId: string, selectedSuite?: string, repository = root): void {
  invalidateQualification(repository)
  if (selectedSuite)
    rmSync(resolve(repository, '.ci-evidence/stages/integration.json'), { force: true })
  beginIntegrationEvidence(runId, repository)
}
