import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import openapiTS, { astToString, type OpenAPI3 } from 'openapi-typescript'
import type { OpenApiDocument } from '../openapi/types'

export async function generateSchemaTypeScript(
  openApi: OpenApiDocument,
  outputPath: string,
): Promise<void> {
  const ast = await openapiTS(openApi as unknown as OpenAPI3)
  mkdirSync(dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, astToString(ast))
}
