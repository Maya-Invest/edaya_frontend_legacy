import type { ClientRecord } from './client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { environment, sha } from './runtime'

export const releaseBackend = JSON.parse(readFileSync(resolve(import.meta.dirname, 'release-backend.json'), 'utf8')) as {
  repository: string
  commit: string
  schemaFingerprint: string
}

export function assertPublication(target: string, source: string, client: Pick<ClientRecord, 'backendCommit' | 'schemaFingerprint'>, emergency: boolean, approval?: string) {
  if (releaseBackend.repository !== 'Maya-Invest/edaya_backend'
    || client.backendCommit !== sha(releaseBackend.commit)
    || client.schemaFingerprint !== releaseBackend.schemaFingerprint
    || !/^[a-f0-9]{64}$/.test(client.schemaFingerprint)) {
    throw new Error('The prepared client differs from the reviewed Rust release')
  }
  const mode = emergency ? 'emergency' : 'qualified'
  if (approval !== `${environment(target)}:${mode}:${sha(source)}:${releaseBackend.commit}`)
    throw new Error('Missing approval for the exact web release')
}
