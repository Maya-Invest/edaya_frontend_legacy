import type { Reply } from './scenario'

interface FileEntry {
  school: string
  filename: string
  mime: string
  expected: number
  bytes?: ArrayBuffer
}

/** Local upload URLs are scoped to their scenario, like the two registered application origins. */
export function fileStore() {
  const files = new Map<string, FileEntry>()
  let next = 0
  const missing: Reply = { status: 404, body: { code: 'not_found', message: 'File unavailable' } }
  return {
    intent(school: string, origin: string, input: Record<string, unknown>): Reply {
      const id = String(input.attachmentId ?? `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`)
      const current = files.get(id)
      if (current && current.school !== school)
        throw new Error('Cross-school upload')
      const mime = String(input.mimeType)
      files.set(id, { school, mime, filename: String(input.fileName), expected: Number(input.sizeBytes) })
      return { status: 200, body: {
        attachmentId: id,
        storageKey: id,
        uploadUrl: `${origin}/core/files/memory/${encodeURIComponent(id)}`,
        headers: { 'Content-Type': mime },
        expiresAt: null,
        status: 'pending_upload',
      } }
    },
    upload(id: string, bytes: ArrayBuffer, mime: string | null): Reply {
      const file = files.get(id)
      if (!file)
        return missing
      if (bytes.byteLength !== file.expected || mime !== file.mime)
        throw new Error('Upload does not match intent')
      file.bytes = bytes.slice(0)
      return { status: 204, body: null }
    },
    grant(school: string, origin: string, id: string): Reply {
      const file = files.get(id)
      if (!file?.bytes || file.school !== school)
        return missing
      const download = new URL(`/core/files/memory/${encodeURIComponent(id)}`, origin)
      download.searchParams.set('fileName', file.filename)
      return { status: 200, body: { downloadUrl: download.href, expiresAt: null } }
    },
    read(school: string, id: string): Reply {
      const file = files.get(id)
      if (!file?.bytes || file.school !== school)
        return missing
      return { status: 200, body: file.bytes.slice(0), mime: file.mime }
    },
  }
}
