import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateClientDirectory } from './emit/client-dir'
import { extractClientBindingsFromOpenApi } from './extract/bindings'

const [input, output] = Bun.argv.slice(2)
if (!input || !output)
  throw new Error('Expected Rust OpenAPI path and client output directory')
const source = readFileSync(input, 'utf8')
const document = JSON.parse(source)
const bindings = extractClientBindingsFromOpenApi(document)
const src = join(output, 'src')
await generateClientDirectory(document, bindings, src)
writeFileSync(join(src, 'openapi.json'), source)
cpSync(join(import.meta.dir, 'contract'), join(src, 'contract'), { recursive: true })
for (const file of ['package.json', 'tsconfig.json'])
  cpSync(join(import.meta.dir, '../templates', file), join(output, file))
