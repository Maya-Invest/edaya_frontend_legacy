/* eslint-disable style/no-tabs -- the emitted client index keeps its tab-indented export block byte-for-byte */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { ClientBindingsDocument } from '../contract'
import { writeClientBindingsTypeScript } from './bindings'
import { writeCreateClientTypeScript } from './client'
import { generateSchemaTypeScript } from './schema'

const packageRoot = resolve(import.meta.dirname, '../..')
const runtimeTemplatesDir = join(packageRoot, 'templates/runtime')

export const RUNTIME_TEMPLATE_FILES = [
  'entity-resource.ts',
  'entity-envelope.ts',
  'transport.ts',
  'paths.ts',
  'errors.ts',
  'index.ts',
] as const

function copyRuntimeTemplates(clientDir: string): void {
  const runtimeDir = join(clientDir, 'runtime')
  mkdirSync(runtimeDir, { recursive: true })
  const banner = '// @edaya/client-codegen runtime\n'
  for (const fileName of RUNTIME_TEMPLATE_FILES) {
    const source = readFileSync(join(runtimeTemplatesDir, fileName), 'utf8')
    writeFileSync(join(runtimeDir, fileName), `${banner}${source}`)
  }
}

export function formatClientIndexTypeScript(hasAuth = false): string {
  return `export { createSchoolClient, type SchoolClient } from './generated/create-client'
export { clientBindings, type ClientBindings } from './generated/client-bindings'
export { ApiError } from './runtime/errors'
export { unwrapEntity, unwrapEntityList } from './runtime/entity-envelope'
export {
	type BaseEntityResource,
	type DirectSaveEntityResource,
	type EntityQuery,
	EntityResource,
} from './runtime/entity-resource'
export { resolveClientRoutePath, schoolApiPath, SCHOOL_API_BASE_PATH } from './runtime/paths'
export { type Transport, type TransportRequestOptions } from './runtime/transport'
${hasAuth
  ? `import { createSchoolClient } from './generated/create-client'
import type { Transport } from './runtime/transport'
import type { components } from './schema'
/** Account session transport, independent of school JWT exchange. */
export function createAuthClient(transport: Transport) {
  return createSchoolClient<components['schemas']>(transport).auth
}
export type AuthClient = ReturnType<typeof createAuthClient>
`
  : ''}`
}

export async function generateClientDirectory(
  openApi: Parameters<typeof generateSchemaTypeScript>[0],
  bindings: ClientBindingsDocument,
  clientDir: string,
): Promise<void> {
  const generatedDir = join(clientDir, 'generated')
  mkdirSync(generatedDir, { recursive: true })

  copyRuntimeTemplates(clientDir)
  writeClientBindingsTypeScript(bindings, join(generatedDir, 'client-bindings.ts'))
  writeCreateClientTypeScript(bindings, join(generatedDir, 'create-client.ts'))
  writeFileSync(join(clientDir, 'index.ts'), formatClientIndexTypeScript('auth' in bindings))
  await generateSchemaTypeScript(openApi, join(clientDir, 'schema.d.ts'))
}
