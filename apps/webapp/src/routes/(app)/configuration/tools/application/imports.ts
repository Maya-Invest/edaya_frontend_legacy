import type { components } from '$lib/api/schema';

type Schema = components['schemas'];
type Batch = Schema['SchoolImportBatch'];
type Detail = Schema['SchoolImportDetail'];
type Type = Schema['SchoolImportFile']['type'];
type Download = Schema['SchoolImportDownload'];
type Format = 'csv' | 'xlsx';
type Current = () => boolean;

export interface ImportPort {
	history: (input: Schema['SchoolImportHistoryRequest']) => Promise<Schema['SchoolImportHistory']>;
	detail: (input: { batchId: string }) => Promise<Detail>;
	status: (input: { batchId: string }) => Promise<Schema['SchoolImportStatus']>;
	create: (input: Schema['CreateSchoolImportRequest']) => Promise<Batch>;
	settings: (input: Schema['UpdateSchoolImportSettingsRequest']) => Promise<Batch>;
	submit: (input: Schema['SubmitSchoolImportFileRequest']) => Promise<Schema['SchoolImportFile']>;
	validate: (input: { batchId: string }) => Promise<Detail>;
	confirm: (input: Schema['ConfirmSchoolImportRequest']) => Promise<Batch>;
	retry: (input: { batchId: string }) => Promise<Detail>;
	cancel: (input: { batchId: string }) => Promise<Batch>;
	candidates: (input: Schema['SchoolImportCandidatesRequest']) => Promise<Schema['SchoolImportCandidates']>;
	resolve: (input: Schema['ResolveSchoolImportRequest']) => Promise<Detail>;
	template: (input: Schema['SchoolImportTemplateRequest']) => Promise<Download>;
	export: (input: Schema['ExportSchoolImportRequest']) => Promise<Schema['SchoolImportExport']>;
	report: (input: Schema['SchoolImportReportRequest']) => Promise<Download>;
}

export interface ImportFiles {
	encode: (bytes: Uint8Array) => string;
	download: (file: Download) => void;
	limitMessage: () => string;
}

type Transfer = <T>(request: () => Promise<T>, options: { current: Current }) => Promise<T | null>;
interface Upload {
	name: string;
	size: number;
	arrayBuffer: () => Promise<ArrayBuffer>;
}

export function approvedPreview(detail: Detail | null) {
	const batch = detail?.batch;
	if (!batch || batch.state !== 'validated' || !batch.previewDigest || !detail?.rows.some(row => row.outcome === 'pending'))
		return null;
	return { batchId: batch.id, revision: batch.revision, previewDigest: batch.previewDigest };
}

export function importService(port: () => ImportPort, files: ImportFiles, transfer: Transfer) {
	async function download(request: () => Promise<Download>, current: Current) {
		const result = await transfer(request, { current });
		if (result && current())
			files.download(result);
	}

	return {
		history: (before?: string) => port().history(before ? { limit: 100, before } : { limit: 100 }),
		detail: (batchId: string) => port().detail({ batchId }),
		status: (batchId: string) => port().status({ batchId }),
		create: (academicYearId: string, defaultOnExisting: Batch['defaultOnExisting'], date: string) =>
			port().create({ academicYearId, defaultOnExisting, enrollmentEffectiveDate: date || null }),
		settings: (batchId: string, defaultOnExisting: Batch['defaultOnExisting'], date: string) =>
			port().settings({ batchId, defaultOnExisting, enrollmentEffectiveDate: date || null }),
		async submit(batchId: string, file: Upload, type: Type, fileId: string | undefined, current: Current) {
			if (file.size > 5 * 1024 * 1024)
				throw new Error(files.limitMessage());
			const bytes = new Uint8Array(await file.arrayBuffer());
			if (!current())
				throw new Error('Import closed');
			return port().submit({ batchId, type, fileId, fileName: file.name, base64: files.encode(bytes) });
		},
		validate: (batchId: string) => port().validate({ batchId }),
		confirm: (input: Schema['ConfirmSchoolImportRequest']) => port().confirm(input),
		retry: (batchId: string) => port().retry({ batchId }),
		cancel: (batchId: string) => port().cancel({ batchId }),
		candidates: (input: Schema['SchoolImportCandidatesRequest']) => port().candidates(input),
		resolve: (input: Schema['ResolveSchoolImportRequest']) => port().resolve(input),
		template: (type: Type, format: Format, current: Current) => download(() => port().template({ type, format }), current),
		report: (batchId: string, fileId: string, format: Format, current: Current) => download(() => port().report({ batchId, fileId, format }), current),
		async export(type: Type, academicYearId: string, format: Format, current: Current) {
			let after: string | undefined;
			let page = 1;
			do {
				const result = await transfer(() => port().export({ type, academicYearId, format, after, limit: 500 }), { current });
				if (!result || !current())
					return;
				files.download({ ...result, fileName: result.fileName.replace(/\.(csv|xlsx)$/, `-${page}.$1`) });
				after = result.nextCursor ?? undefined;
				page++;
			} while (after && current());
		},
	};
}
