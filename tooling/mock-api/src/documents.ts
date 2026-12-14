import type { fileStore } from './files'
import type fixture from './fixtures/school.json'
import type { Reply } from './scenario'

type Input = Record<string, unknown>
const ok = (body: unknown): Reply => ({ status: 200, body: structuredClone(body) })
const template = {
  templateKey: 'schooling-certificate.v1',
  templateVersion: '1',
  locales: ['en', 'fr'],
  format: 'pdf',
  sourceType: 'enrollment',
  numberingKind: 'certificate',
  familyDownload: true,
  teacherOperational: false,
  titles: { en: 'Schooling certificate', fr: 'Certificat de scolarité' },
}

// A single synthetic page. The frontend only owns the transfer and download.
function certificate() {
  const stream = 'BT /F1 16 Tf 72 720 Td (Schooling certificate - SC-001) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ]
  let pdf = '%PDF-1.4\n'
  let table = '0000000000 65535 f \n'
  for (const [i, object] of objects.entries()) {
    table += `${String(pdf.length).padStart(10, '0')} 00000 n \n`
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`
  }
  return new TextEncoder().encode(`${pdf}xref\n0 6\n${table}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`)
}

export function documentHandlers(scope: typeof fixture, files: ReturnType<typeof fileStore>, placements: Input[]) {
  const schoolId = scope.provision.schoolId
  const academicYearId = scope.classes[0]!.academicYearId
  const createdAt = '2026-12-13T12:00:00.000Z'
  const id = 'school-certificate'
  const artifactAttachmentId = '00000000-0000-4000-8000-000000000080'
  const fileName = 'SC-001.pdf'
  let copy: Input | undefined
  let pending: Input | undefined
  return (path: string, input: Input, origin: string): Reply | undefined => {
    switch (path) {
      case '/core/commands/create-school-issuance-asset-upload': {
        if (input.purpose !== 'school.stamp')
          throw new Error('Expected a school stamp')
        const intent = files.intent(schoolId, origin, input)
        pending = { ...input, ...intent.body as Input }
        return intent
      }
      case '/core/commands/complete-school-issuance-asset-upload':
        if (!pending || input.id !== pending.attachmentId || input.storageKey !== pending.storageKey || input.schoolId !== schoolId
          || input.ownerId !== schoolId || input.ownerKind !== 'school' || input.purpose !== pending.purpose || input.status !== 'ready'
          || input.fileName !== pending.fileName || input.sizeBytes !== pending.sizeBytes || input.mimeType !== pending.mimeType
          || files.read(schoolId, String(input.id)).status !== 200) {
          throw new Error('Unexpected stamp completion')
        }
        Object.assign(scope.academic.school, { stampAttachmentId: input.id })
        pending = undefined
        return ok(input)
      case '/core/queries/list-document-templates': return ok([template])
      case '/core/queries/list-document-issuances':
        return ok(copy && input.studentId === copy.studentId && input.academicYearId === academicYearId ? [copy] : [])
      case '/core/commands/request-document-issuance': {
        const enrolled = placements.some(item => item.id === input.sourceId && item.studentId === input.studentId && item.academicYearId === academicYearId)
        if (copy || !enrolled || input.templateKey !== template.templateKey || input.academicYearId !== academicYearId || !input.requestId)
          throw new Error('Expected a new certificate for a current enrollment')
        copy = {
          id,
          academicYearId,
          createdAt,
          artifactAttachmentId,
          number: 'SC-001',
          title: input.locale === 'fr' ? template.titles.fr : template.titles.en,
          status: 'ready',
          sourceType: template.sourceType,
          sourceVersion: '1',
          sourceId: input.sourceId,
          studentId: input.studentId,
          templateKey: template.templateKey,
          templateVersion: template.templateVersion,
          locale: input.locale,
          familyDownload: true,
        }
        const bytes = certificate()
        files.intent(schoolId, origin, { attachmentId: artifactAttachmentId, fileName, sizeBytes: bytes.length, mimeType: 'application/pdf' })
        files.upload(artifactAttachmentId, bytes.buffer, 'application/pdf')
        return ok(copy)
      }
      case '/core/queries/grant-document-download': {
        if (!copy || input.id !== id || copy.status !== 'ready')
          throw new Error('Only an issued certificate may be downloaded')
        const grant = files.grant(schoolId, origin, artifactAttachmentId)
        return ok({ ...grant.body as Input, expiresAt: '2026-12-13T13:00:00.000Z', fileName, issuanceId: id })
      }
      case '/core/commands/void-document-issuance':
        if (!copy || input.issuanceId !== id || copy.status !== 'ready' || !input.reason)
          throw new Error('Expected a reason and an issued certificate')
        Object.assign(copy, { status: 'voided', voidedAt: createdAt, voidReason: input.reason })
        return ok(copy)
      default: return undefined
    }
  }
}
