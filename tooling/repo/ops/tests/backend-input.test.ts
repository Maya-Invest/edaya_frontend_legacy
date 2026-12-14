import type { run } from '../runtime'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'bun:test'
import { repository, resolveBackend, rustContract } from '../backend-input'
import { clientInputs, generatorFingerprint } from '../client'

const hash = 'a'.repeat(40)
const other = 'b'.repeat(40)
test('matching branches are exact, including slashes; absent matches use dev', async () => {
  const execute: typeof run = async command => command[1] === 'ls-remote' ? `${hash}\trefs/heads/feature/demo\n${other}\trefs/heads/dev` : ''
  expect(await resolveBackend('feature/demo', true, execute)).toEqual({ requested: 'feature/demo', selected: 'feature/demo', commit: hash, fallback: false })
  expect(await resolveBackend('missing', true, execute)).toEqual({ requested: 'missing', selected: 'dev', commit: other, fallback: true })
  await expect(resolveBackend('missing', true, async () => '')).rejects.toThrow('fallback dev is absent')
})
test('authentication and transport failures propagate without retrying dev', async () => {
  for (const message of ['authentication failed', 'network failed']) {
    let lookups = 0
    const execute: typeof run = async (command) => {
      if (command[1] === 'ls-remote') {
        lookups++
        throw new Error(message)
      }
      return ''
    }
    await expect(resolveBackend('feature/demo', true, execute)).rejects.toThrow(message)
    expect(lookups).toBe(1)
  }
})
test('fixed refs resolve once and never use branch fallback', async () => {
  const calls: readonly string[][] = []
  const execute: typeof run = async (command) => {
    (calls as string[][]).push([...command])
    return command[1] === 'rev-parse' ? hash : ''
  }
  expect((await resolveBackend('staging', false, execute)).commit).toBe(hash)
  expect(calls.some(command => command[1] === 'ls-remote')).toBe(false)
  const fail: typeof run = async (command) => {
    if (command[1] === 'fetch')
      throw new Error('missing explicit ref')
    return ''
  }
  await expect(resolveBackend('missing', false, fail)).rejects.toThrow('missing explicit ref')
})
test('only a Rust contract works, and edits at the same revision invalidate the cache', () => {
  expect(repository).toBe('https://github.com/Maya-Invest/edaya_backend_rust.git')
  const directory = mkdtempSync(resolve(tmpdir(), 'rust-input-'))
  try {
    writeFileSync(resolve(directory, 'Cargo.lock'), 'one')
    mkdirSync(resolve(directory, 'contracts'))
    const schema = resolve(directory, 'contracts/openapi.json')
    expect(() => rustContract(directory)).toThrow()
    writeFileSync(schema, '{}')
    expect(() => rustContract(directory)).toThrow('OpenAPI')
    const document = { openapi: '3.1.0', paths: { '/test': {} }, components: { schemas: {} } }
    writeFileSync(schema, JSON.stringify(document))
    const first = clientInputs(directory, hash)
    expect(clientInputs(directory, hash)).toEqual(first)
    expect(clientInputs(directory, other).cacheKey).not.toBe(first.cacheKey)
    writeFileSync(schema, JSON.stringify({ ...document, info: { version: '2' } }))
    expect(clientInputs(directory, hash).cacheKey).not.toBe(first.cacheKey)
    const second = clientInputs(directory, hash)
    writeFileSync(resolve(directory, 'Cargo.lock'), 'two')
    expect(clientInputs(directory, hash).cacheKey).not.toBe(second.cacheKey)
    writeFileSync(resolve(directory, 'bun.lock'), 'test')
    writeFileSync(resolve(directory, 'package.json'), '{}')
    const original = generatorFingerprint(directory)
    mkdirSync(resolve(directory, 'templates'))
    writeFileSync(resolve(directory, 'templates/runtime.ts'), 'changed')
    expect(generatorFingerprint(directory)).not.toBe(original)
  }
  finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
