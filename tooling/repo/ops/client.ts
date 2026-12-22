import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { repository, rustContract } from './backend-input'
import { backendBranch, digest, environment, gitEnvironment, hashes, root, run, sha, verifyBackend, writeJson } from './runtime'

export interface ClientRecord {
  formatVersion: 1
  backendCommit: string
  schemaFingerprint: string
  artifacts: Record<string, string>
  generator: string
  cacheKey: string
}
export function clientOptions(args: string[]): {
  target: string
  backendRoot?: string
  ref?: string
} {
  const target = environment(args[0] ?? 'staging')
  const result: {
    target: string
    backendRoot?: string
    ref?: string
  } = { target }
  for (let i = 1; i < args.length; i += 2) {
    const value = args[i + 1]
    if (!value || value.startsWith('-') || /[\r\n]/.test(value))
      throw new Error('Expected explicit client option value')
    if (args[i] === '--backend-root')
      result.backendRoot = value
    else if (args[i] === '--ref')
      result.ref = value
    else
      throw new Error('Expected --ref or --backend-root')
  }
  if (result.ref && result.backendRoot)
    throw new Error('Use a reference or an existing checkout, not both')
  if (result.ref && process.env.CI === 'true')
    throw new Error('CI backend overrides belong in the manual validation workflow')
  return result
}
const generatorRoot = resolve(root, 'tooling/codegen/typescript')

export function generatorFingerprint(directory = generatorRoot) {
  return digest(JSON.stringify([
    digest(readFileSync(import.meta.filename)),
    ...['package.json', 'bun.lock'].map(file => digest(readFileSync(resolve(directory, file)))),
    hashes(resolve(directory, 'src')),
    hashes(resolve(directory, 'templates')),
  ]))
}

export function clientInputs(backend: string, commit: string) {
  const schema = rustContract(backend)
  const schemaFingerprint = digest(readFileSync(schema))
  const generator = generatorFingerprint()
  const cacheKey = digest(JSON.stringify([
    sha(commit),
    schemaFingerprint,
    generator,
    Bun.version,
    digest(readFileSync(resolve(backend, 'Cargo.lock'))),
    digest(readFileSync(resolve(root, 'bun.lock'))),
  ]))
  return { schema, schemaFingerprint, generator, cacheKey }
}

export async function acquireClient(target = 'staging', backendRoot?: string, override?: string): Promise<ClientRecord> {
  environment(target)
  const backend = resolve(backendRoot ?? resolve(root, '.ci/edaya_backend_rust'))
  if (!backendRoot) {
    const ref = override ?? backendBranch(target)
    const env = gitEnvironment(process.env.BACKEND_CHECKOUT_TOKEN)
    if (!existsSync(resolve(backend, '.git')))
      await run(['git', 'clone', '--no-checkout', repository, backend], { quiet: true, env })
    await run(['git', 'fetch', 'origin', ref], { cwd: backend, quiet: true, env })
    const commit = sha(await run(['git', 'rev-parse', 'FETCH_HEAD'], { cwd: backend, quiet: true }))
    await run(['git', 'checkout', '--detach', commit], { cwd: backend, quiet: true })
  }
  const commit = sha(await run(['git', 'rev-parse', 'HEAD'], { cwd: backend, quiet: true }))
  const allowModified = Boolean(backendRoot) && process.env.CI !== 'true'
  await verifyBackend(backend, process.env.CI_BACKEND_SHA ?? commit, { allowModified })
  const { schema, schemaFingerprint, generator, cacheKey } = clientInputs(backend, commit)
  const cache = resolve(root, '.cache/clients', cacheKey)
  const output = resolve(root, '.generated/api-client')
  const restore = (directory: string, record: ClientRecord) => {
    rmSync(output, { recursive: true, force: true })
    cpSync(directory, output, { recursive: true })
    writeJson(resolve(root, '.generated/client.json'), record)
    return record
  }
  if (existsSync(resolve(cache, 'record.json'))) {
    const record = JSON.parse(readFileSync(resolve(cache, 'record.json'), 'utf8')) as ClientRecord
    if (record.formatVersion === 1 && record.schemaFingerprint === schemaFingerprint && record.generator === generator && record.cacheKey === cacheKey && record.backendCommit === commit && JSON.stringify(record.artifacts) === JSON.stringify(hashes(resolve(cache, 'client'))))
      return restore(resolve(cache, 'client'), record)
  }
  const client = resolve(cache, 'client')
  rmSync(cache, { recursive: true, force: true })
  mkdirSync(client, { recursive: true })
  await run(['bun', 'install', '--frozen-lockfile', '--ignore-scripts'], { cwd: generatorRoot })
  await run(['bun', '--no-env-file', 'src/generate.ts', schema, client], { cwd: generatorRoot })
  await run(['bun', 'node_modules/typescript/bin/tsc', '-p', client], { cwd: generatorRoot })
  rmSync(resolve(client, 'tsconfig.json'))
  if (digest(readFileSync(resolve(client, 'src/openapi.json'))) !== schemaFingerprint)
    throw new Error('Generated contract differs from Rust input')
  const record: ClientRecord = { formatVersion: 1, backendCommit: commit, schemaFingerprint, artifacts: hashes(client), generator, cacheKey }
  writeJson(resolve(cache, 'record.json'), record)
  return restore(resolve(cache, 'client'), record)
}
export function checkClient(installed = true): ClientRecord {
  const record = JSON.parse(readFileSync(resolve(root, '.generated/client.json'), 'utf8')) as ClientRecord
  sha(record.backendCommit)
  if (record.generator !== generatorFingerprint())
    throw new Error('Client preparation changed; run generate client')
  if (record.formatVersion !== 1 || record.artifacts['src/openapi.json'] !== record.schemaFingerprint || JSON.stringify(hashes(resolve(root, '.generated/api-client'))) !== JSON.stringify(record.artifacts))
    throw new Error('Missing or modified prepared client; run generate client')
  if (process.env.CI_BACKEND_SHA && record.backendCommit !== process.env.CI_BACKEND_SHA)
    throw new Error('Prepared client and integration backend differ')
  if (installed) {
    for (const app of ['webapp', 'webadmin']) {
      const directory = resolve(root, 'apps', app, 'node_modules/@maya-invest/edaya-api-client')
      for (const [file, checksum] of Object.entries(record.artifacts)) {
        if (!existsSync(resolve(directory, file)) || digest(readFileSync(resolve(directory, file))) !== checksum)
          throw new Error('Installed client differs from prepared input; run generate dependencies')
      }
    }
    const frozen = JSON.parse(readFileSync(resolve(root, '.generated/dependencies.json'), 'utf8')) as {
      lockSha256: string
      clientChecksum: string
    }
    if (frozen.lockSha256 !== digest(readFileSync(resolve(root, 'bun.lock'))) || frozen.clientChecksum !== digest(readFileSync(resolve(root, '.generated/client.json'))))
      throw new Error('Dependency inputs changed; run generate dependencies')
  }
  return record
}
export async function installPreparedDependencies(): Promise<void> {
  checkClient(false)
  // Bun caches file dependencies; force refresh so unchanged package versions cannot reuse old source.
  await run(['bun', 'install', '--ignore-scripts', '--force'])
  await run(['bun', 'install', '--frozen-lockfile', '--ignore-scripts'])
  writeJson(resolve(root, '.generated/dependencies.json'), { lockSha256: digest(readFileSync(resolve(root, 'bun.lock'))), clientChecksum: digest(readFileSync(resolve(root, '.generated/client.json'))) })
  checkClient()
  // Vite's optimizer key does not include the contents of file dependencies.
  for (const app of ['webapp', 'webadmin'])
    rmSync(resolve(root, 'apps', app, 'node_modules/.vite'), { recursive: true, force: true })
}
