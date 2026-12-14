import type { ValidateFunction } from 'ajv'
import { readFileSync } from 'node:fs'
import Ajv from 'ajv'
import formats from 'ajv-formats'

interface Media { content?: Record<string, { schema?: object }> }
interface Operation {
  requestBody?: Media
  responses: Record<string, Media>
  parameters?: { in: string, name: string, required?: boolean, schema?: object }[]
}
interface Document { components: object, paths: Record<string, Record<string, Operation>> }

/** Compile only exercised operations, using the same immutable input as the two apps. */
function openapi30(_key: string, value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return value
  const schema = value as Record<string, unknown>
  for (const [key, limit] of [['exclusiveMinimum', 'minimum'], ['exclusiveMaximum', 'maximum']] as const) {
    if (typeof schema[key] !== 'boolean')
      continue
    if (schema[key])
      schema[key] = schema[limit]
    else delete schema[key]
  }
  if (schema.nullable === true) {
    delete schema.nullable
    return { anyOf: [{ type: 'null' }, schema] }
  }
  return value
}

export function createContract() {
  const doc: Document = JSON.parse(readFileSync(new URL('../../../.generated/api-client/src/openapi.json', import.meta.url), 'utf8'), openapi30)
  const ajv = new Ajv({ strict: false, inlineRefs: false, validateFormats: true })
  formats(ajv)
  ajv.addSchema({ components: doc.components }, 'urn:edaya:contract')
  const validators = new Map<object, ValidateFunction>()
  function check(schema: object | undefined, value: unknown, location: string) {
    if (!schema)
      return
    let validate = validators.get(schema)
    if (!validate) {
      const qualified = JSON.stringify(schema).replaceAll('"#/components/', '"urn:edaya:contract#/components/')
      validate = ajv.compile(JSON.parse(qualified))
      validators.set(schema, validate)
    }
    if (!validate(value))
      throw new Error(`${location} ${ajv.errorsText(validate.errors)}`)
  }
  const patterns = Object.keys(doc.paths).filter(key => key.includes('{')).map(key => ({
    key,
    pattern: new RegExp(`^${key.replace(/\{[^}]+\}/g, '([^/]+)')}$`),
  }))
  return (method: string, url: URL, input: unknown) => {
    const path = doc.paths[url.pathname] ? url.pathname : patterns.find(p => p.pattern.test(url.pathname))?.key
    const name = `${method} ${path ?? url.pathname}`
    const op = path && doc.paths[path]?.[method.toLowerCase()]
    if (!op)
      throw new Error(`Unexpected operation ${name}`)
    const schema = op.requestBody?.content?.['application/json']?.schema
    if (input !== undefined || schema)
      check(schema, input, `${name} request`)
    for (const param of op.parameters ?? []) {
      if (param.in !== 'query')
        continue
      const raw = url.searchParams.get(param.name)
      if (raw === null && !param.required)
        continue
      if (raw === null)
        throw new Error(`${name} missing ${param.name}`)
      const query = param.schema as { type?: string, anyOf?: { type?: string }[] } | undefined
      const type = query?.type ?? query?.anyOf?.find(entry => entry.type !== 'null')?.type
      let value: unknown = raw
      if ((type === 'integer' || type === 'number') && raw.trim())
        value = Number(raw)
      if (type === 'boolean' && (raw === 'true' || raw === 'false'))
        value = raw === 'true'
      check(param.schema, value, `${name} query ${param.name}`)
    }
    return (status: number, body: unknown) => {
      const response = op.responses[status] ?? op.responses.default
      if (!response)
        throw new Error(`${name} unexpected status ${status}`)
      check(response.content?.['application/json']?.schema, body, `${name} response ${status}`)
    }
  }
}
