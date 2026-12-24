import { expect, test } from 'bun:test'
import { assertPublication, releaseBackend } from '../publication'

const source = 'a'.repeat(40)
const target = 'staging'
const client = { backendCommit: releaseBackend.commit, schemaFingerprint: releaseBackend.schemaFingerprint }
const approval = `staging:qualified:${source}:${client.backendCommit}`

test('publication approval binds the release mode, exact web revision and reviewed Rust client', () => {
  expect(() => assertPublication(target, source, client, false, approval)).not.toThrow()
  for (const invalid of [undefined, '', approval.replace('staging', 'production'), approval.replace(source, 'b'.repeat(40))])
    expect(() => assertPublication(target, source, client, false, invalid)).toThrow()
  expect(() => assertPublication(target, source, client, true, approval)).toThrow()
  expect(() => assertPublication(target, source, client, true, approval.replace('qualified', 'emergency'))).not.toThrow()
  for (const key of ['backendCommit', 'schemaFingerprint'])
    expect(() => assertPublication(target, source, { ...client, [key]: 'b'.repeat(40) }, false, approval)).toThrow()
})
