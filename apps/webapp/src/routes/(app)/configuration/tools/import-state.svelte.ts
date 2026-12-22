import type { runMutation } from '$lib/api/mutations/run-mutation';
import type { components } from '$lib/api/schema';
import type { PageLoadState } from '$lib/page/load-state';
import type { Cells, Replacement } from './application/import-corrections';
import type { ImportRow } from './application/import-review';
import type { importService } from './application/imports';
import { SvelteMap } from 'svelte/reactivity';
import { check, CorrectionError, correctionRows, mergeCorrections } from './application/import-corrections';
import { latestFiles } from './application/import-review';
import { approvedPreview } from './application/imports';

type Batch = components['schemas']['SchoolImportBatch'];
type Detail = components['schemas']['SchoolImportDetail'];
export type ImportMode = Batch['defaultOnExisting'];
export type DurableImportType = Detail['files'][number]['type'];
const IMPORT_VERSIONS = ['students', 'guardians', 'teachers', 'staff', 'subjects', 'planning', 'enrollments', 'billing', 'payments'] as const;

interface Workbook {
	countSourceRows: (file: File) => Promise<number>;
	readCorrections: (files: File[]) => Promise<Cells[]>;
	saveCorrections: (rows: Cells[], format: 'csv' | 'xlsx', current: () => boolean) => Promise<void>;
	writeTable: (rows: Cells[], name: string, external: boolean) => Promise<File>;
}

export interface ImportDependencies {
	workbook: () => Promise<Workbook>;
	service: ReturnType<typeof importService>;
	runMutation: typeof runMutation;
	translate: (key: string) => string;
	bump: (key: typeof IMPORT_VERSIONS[number]) => void;
	status: (error: unknown) => number | undefined;
	schedule: (callback: () => void, delay: number) => () => void;
}

/** Closing stops local polling, never the persisted batch. */
export class DataImportState {
	constructor(private readonly dependencies: ImportDependencies) {}
	detail = $state<Detail | null>(null);
	history = $state<Batch[]>([]);
	busy = $state(false);
	loading = $state(false);
	error = $state('');
	historyError = $state('');
	mutationError = $state('');
	readStatus = $state<PageLoadState>('ready');
	savedRefreshFailed = $state(false);
	previewStale = $state(false);
	private scope = '';
	private generation = 0;
	private readGeneration = 0;
	private cancelPoll?: () => void;
	private activeId: string | null = null;
	private previousCounts = '';
	private get service() { return this.dependencies.service; }

	private capture() {
		const generation = this.generation;
		return () => generation === this.generation;
	}

	get canExecute() {
		return !this.busy && !this.error && !this.previewStale && Boolean(approvedPreview(this.detail));
	}

	disconnect() {
		this.discardCorrections();
		this.transferring = false;
		this.generation++;
		this.readGeneration++;
		this.busy = false;
		this.cancelPoll?.();
		this.cancelPoll = undefined;
		this.loading = false;
	}

	clear() {
		this.disconnect();
		this.detail = null;
		this.history = [];
		this.drafts.clear();
		this.hasOlder = false;
		this.error = '';
		this.historyError = '';
		this.mutationError = '';
		this.savedRefreshFailed = false;
		this.previewStale = false;
		this.readStatus = 'ready';
		this.activeId = null;
		this.previousCounts = '';
	}

	async connect(batchId: string | null, scope: string) {
		this.disconnect();
		if (scope !== this.scope) {
			this.clear();
			this.scope = scope;
		}
		this.activeId = batchId;
		if (this.detail?.batch.id !== batchId) {
			this.detail = null;
			this.error = '';
			this.mutationError = '';
			this.savedRefreshFailed = false;
			this.previewStale = false;
		}
		this.readStatus = batchId ? (this.detail ? 'refreshing' : 'loading') : 'ready';
		await Promise.all([this.loadHistory(), this.refresh()]);
	}

	async loadHistory() {
		const generation = this.generation;
		this.loading = true;
		try {
			const history = await this.service.history();
			if (generation === this.generation) {
				this.history = history.batches;
				this.hasOlder = history.batches.length === 100;
				this.historyError = '';
			}
		}
		catch {
			if (generation === this.generation)
				this.historyError = this.dependencies.translate('durableImport.historyError');
		}
		finally {
			if (generation === this.generation)
				this.loading = false;
		}
	}

	async moreHistory() {
		const generation = this.generation;
		const before = this.history.at(-1)?.id;
		if (!before || this.loading)
			return;
		this.loading = true;
		try {
			const next = await this.service.history(before);
			if (generation === this.generation) {
				this.hasOlder = next.batches.length === 100 && next.batches.at(-1)?.id !== before;
				this.history = [...new SvelteMap([...this.history, ...next.batches].map(batch => [batch.id, batch])).values()];
				this.historyError = '';
			}
		}
		catch {
			if (generation === this.generation)
				this.historyError = this.dependencies.translate('durableImport.historyError');
		}
		finally {
			if (generation === this.generation)
				this.loading = false;
		}
	}

	private applyDetail(detail: Detail) {
		this.detail = detail;
		const type = detail.files[0]?.type;
		if (type && detail.files.every(file => file.type === type)) {
			if (['draft', 'validated'].includes(detail.batch.state))
				this.drafts.set(type, detail.batch.id);
			else if (this.drafts.get(type) === detail.batch.id)
				this.drafts.delete(type);
		}
		this.previewStale = false;
		this.history = this.history.map(batch => batch.id === detail.batch.id ? detail.batch : batch);
		const counts = JSON.stringify(detail.counts);
		if (counts !== this.previousCounts) {
			for (const key of IMPORT_VERSIONS)
				this.dependencies.bump(key);
			this.previousCounts = counts;
		}
	}

	private applyBatch(batch: Batch) {
		this.activeId = batch.id;
		this.detail = this.detail?.batch.id === batch.id
			? { ...this.detail, batch }
			: { batch, files: [], rows: [], counts: {} };
		this.history = [batch, ...this.history.filter(item => item.id !== batch.id)];
		if (batch.state === 'draft')
			this.previewStale = true;
	}

	async refresh(progressOnly = false): Promise<boolean> {
		this.cancelPoll?.();
		this.cancelPoll = undefined;
		if (!this.activeId)
			return true;
		const generation = this.generation;
		const read = ++this.readGeneration;
		const batchId = this.activeId;
		const current = () => generation === this.generation && read === this.readGeneration && batchId === this.activeId;
		this.readStatus = this.detail ? 'refreshing' : 'loading';
		let completionReadFailed = false;
		try {
			if (progressOnly && this.detail) {
				const status = await this.service.status(batchId);
				if (!current())
					return false;
				this.applyDetail({ ...this.detail, batch: status.batch, counts: status.counts });
				completionReadFailed = status.batch.state !== 'running';
				if (status.batch.state === 'running') {
					this.error = '';
					this.readStatus = 'ready';
					return true;
				}
			}
			const detail = await this.service.detail(batchId);
			if (!current())
				return false;
			this.applyDetail(detail);
			this.error = '';
			this.readStatus = 'ready';
			this.savedRefreshFailed = false;
			completionReadFailed = false;
			return true;
		}
		catch (error) {
			if (current()) {
				const status = this.dependencies.status(error);
				this.readStatus = status === 401 || status === 403
					? 'denied'
					: status === 404 ? 'unavailable' : 'error';
				this.error = this.dependencies.translate('durableImport.loadError');
				if (this.readStatus === 'denied' || this.readStatus === 'unavailable') {
					this.discardCorrections();
					this.detail = null;
					for (const [type, id] of this.drafts) {
						if (id === batchId)
							this.drafts.delete(type);
					}
				}
			}
			return false;
		}
		finally {
			if (current() && this.detail && (this.detail.batch.state === 'running' || completionReadFailed)) {
				this.cancelPoll = this.dependencies.schedule(() => {
					void this.refresh(this.detail?.batch.state === 'running');
				}, 3000);
			}
		}
	}

	private async mutate<T>(request: () => Promise<T>, message: string, apply?: (result: T) => void) {
		if (this.busy)
			return null;
		const generation = this.generation;
		this.readGeneration++; // A prior read must not replace the confirmed write response.
		this.busy = true;
		this.mutationError = '';
		try {
			const result = await this.dependencies.runMutation(async () => {
				try {
					return await request();
				}
				catch (error) {
					if (generation === this.generation) {
						const conflict = this.dependencies.status(error) === 409;
						if (conflict)
							this.previewStale = true;
						this.mutationError = this.dependencies.translate(conflict ? 'mutation.conflict' : 'durableImport.writeError');
					}
					throw error;
				}
			}, {
				current: () => generation === this.generation,
				successMessage: ['durableImport.created', 'durableImport.uploaded', 'durableImport.settingsSaved', 'durableImport.validated'].includes(message) ? undefined : this.dependencies.translate(message),
				versionKeys: [...IMPORT_VERSIONS],
				onSuccess: async (confirmed) => {
					if (generation !== this.generation)
						return;
					apply?.(confirmed);
					if (!await this.refresh() && generation === this.generation) {
						this.savedRefreshFailed = true;
						throw new Error(this.dependencies.translate('mutation.savedRefreshFailed'));
					}
				},
			});
			return generation === this.generation ? result : null;
		}
		finally {
			if (generation === this.generation)
				this.busy = false;
		}
	}

	create(academicYearId: string, defaultOnExisting: ImportMode, enrollmentEffectiveDate: string) {
		return this.mutate(() => this.service.create(academicYearId, defaultOnExisting, enrollmentEffectiveDate), 'durableImport.created', batch => this.applyBatch(batch));
	}

	settings(defaultOnExisting: ImportMode, enrollmentEffectiveDate: string) {
		const batchId = this.detail?.batch.id;
		if (!batchId)
			return Promise.resolve(null);
		return this.mutate(() => this.service.settings(batchId, defaultOnExisting, enrollmentEffectiveDate), 'durableImport.settingsSaved', batch => this.applyBatch(batch));
	}

	async submit(file: File, type: DurableImportType, fileId?: string) {
		const batchId = this.detail?.batch.id;
		if (!batchId)
			return null;
		const current = this.capture();
		return this.mutate(() => this.service.submit(batchId, file, type, fileId, current), 'durableImport.uploaded', (saved) => {
			this.previewStale = true;
			if (this.detail)
				this.detail = { ...this.detail, files: [...this.detail.files.filter(existing => existing.fileId !== saved.fileId), saved] };
		});
	}

	validate() {
		const batchId = this.detail?.batch.id;
		return batchId ? this.mutate(() => this.service.validate(batchId), 'durableImport.validated', detail => this.applyDetail(detail)) : Promise.resolve(null);
	}

	confirm() {
		const payload = approvedPreview(this.detail);
		if (!payload || !this.canExecute)
			return Promise.resolve(null);
		return this.mutate(() => this.service.confirm(payload), 'durableImport.started', result => this.applyBatch(result));
	}

	retry() {
		const batchId = this.detail?.batch.id;
		return batchId ? this.mutate(() => this.service.retry(batchId), 'durableImport.validated', detail => this.applyDetail(detail)) : Promise.resolve(null);
	}

	cancel() {
		const batchId = this.detail?.batch.id;
		return batchId ? this.mutate(() => this.service.cancel(batchId), 'durableImport.cancelled', batch => this.applyBatch(batch)) : Promise.resolve(null);
	}

	async candidates(rowId: string, field: string) {
		const generation = this.generation;
		const batch = this.detail?.batch;
		if (!batch)
			return null;
		const result = await this.dependencies.runMutation(() => this.service.candidates({ batchId: batch.id, rowId, field }), { current: this.capture() });
		return result && generation === this.generation && this.detail?.batch.revision === result.revision ? result : null;
	}

	resolve(rowId: string, field: string, targetId?: string, decision?: 'create' | 'update') {
		const batch = this.detail?.batch;
		if (!batch)
			return Promise.resolve(null);
		return this.mutate(() => this.service.resolve({ batchId: batch.id, revision: batch.revision, rowId, field, targetId, decision }), 'durableImport.resolved', detail => this.applyDetail(detail));
	}

	export(type: DurableImportType, academicYearId: string, format: 'csv' | 'xlsx') {
		return this.service.export(type, academicYearId, format, this.capture());
	}

	template(type: DurableImportType, format: 'csv' | 'xlsx') {
		return this.service.template(type, format, this.capture());
	}

	async report(fileId: string, format: 'csv' | 'xlsx' = 'xlsx') {
		const batchId = this.detail?.batch.id;
		if (batchId)
			await this.service.report(batchId, fileId, format, this.capture());
	}

	readonly drafts = new SvelteMap<DurableImportType, string>();
	hasOlder = $state(false);
	corrections = $state.raw<Replacement[]>([]);
	correctionError = $state('');
	transferring = $state(false);
	private correctionRevision = -1;

	discardCorrections() {
		this.corrections = [];
		this.correctionError = '';
		this.correctionRevision = -1;
	}

	private async transfer(action: (detail: Detail, current: () => boolean) => Promise<void>) {
		const detail = this.detail;
		if (!detail || this.busy || this.transferring)
			return;
		const active = this.capture();
		const current = () => active() && this.detail?.batch.id === detail.batch.id
			&& this.detail.batch.revision === detail.batch.revision;
		this.transferring = true;
		this.correctionError = '';
		try {
			await action(detail, current);
		}
		catch (error) {
			if (active())
				this.correctionError = this.dependencies.translate(`guided.${error instanceof CorrectionError ? error.message : 'invalidCorrection'}`);
		}
		finally {
			if (active())
				this.transferring = false;
		}
	}

	async countSourceRows(file: File) {
		const workbook = await this.dependencies.workbook();
		return workbook.countSourceRows(file);
	}

	downloadSelection(rows: ImportRow[], format: 'csv' | 'xlsx') {
		return this.transfer(async (detail, current) => {
			const { saveCorrections } = await this.dependencies.workbook();
			const selection = correctionRows(detail, rows, this.dependencies.translate('guided.noClass'));
			if (current() && selection.length)
				await saveCorrections(selection, format, current);
		});
	}

	prepareCorrections(files: File[]) {
		this.discardCorrections();
		return this.transfer(async (detail, current) => {
			const { readCorrections } = await this.dependencies.workbook();
			const changes = await readCorrections(files);
			if (!current())
				return;
			this.corrections = mergeCorrections(detail, changes);
			this.correctionRevision = detail.batch.revision;
		});
	}

	async applyCorrections() {
		const batch = this.detail?.batch;
		if (!batch || !this.corrections.length || this.busy || this.transferring)
			return;
		const current = this.capture();
		const plan = this.corrections;
		this.transferring = true;
		try {
			const { writeTable } = await this.dependencies.workbook();
			const uploads = [];
			for (const part of plan) {
				const file = await writeTable(part.rows, part.file.fileName, false);
				check(file.size <= 5 * 1024 * 1024, 'fileLimit');
				uploads.push({ file, source: part.file });
			}
			if (!current() || !await this.refresh() || !current())
				return;
			check(this.detail?.batch.revision === this.correctionRevision && this.detail.batch.id === batch.id, 'staleCorrection');
			for (const { file, source } of uploads) {
				check(this.detail && latestFiles(this.detail).get(source.fileId)?.id === source.id, 'staleCorrection');
				if (!await this.submit(file, source.type, source.fileId) || !current() || this.savedRefreshFailed)
					return;
				this.corrections = this.corrections.slice(1);
				this.correctionRevision = this.detail.batch.revision;
			}
			await this.validate();
		}
		catch (error) {
			if (current())
				this.correctionError = this.dependencies.translate(`guided.${error instanceof CorrectionError ? error.message : 'invalidCorrection'}`);
		}
		finally {
			if (current())
				this.transferring = false;
		}
	}
}
