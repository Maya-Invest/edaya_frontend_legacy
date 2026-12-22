<script lang="ts">
	import type { ImportFile, ImportRow } from '../application/import-review';
	import type { DataImportState } from '../import-state.svelte';
	import SelectField from '$lib/components/ui/SelectField.svelte';
	import { t } from '$lib/i18n';
	import { CheckCircle2, ChevronDown, Download, FileUp } from '$lib/icons';
	import { blocked, warning } from '../application/import-review';
	import ImportDialog from './ImportDialog.svelte';

	const { state: importer, rows, preferWarnings, source, amount, all, files, openCorrections }: {
		state: DataImportState;
		rows: ImportRow[];
		preferWarnings: boolean;
		source: string;
		all: ImportRow[];
		files: Map<string, ImportFile>;
		openCorrections: () => void;
		amount: (n: number, unit?: 'file' | 'row') => string;
	} = $props();
	const errors = $derived(rows.filter(blocked));
	const warnings = $derived(rows.filter(row => row.outcome === 'pending' && warning(row)));
	const scope = $derived(!errors.length || (preferWarnings && warnings.length) ? 'warnings' : 'errors');
	let options = $state(false);
	let selectedSource = $state('');
	let chosen = $state('');
	let format = $state<'csv' | 'xlsx'>('xlsx');
	const selected = $derived(scope === 'errors' ? errors : warnings);
	const custom = $derived(all.filter(row => (!selectedSource || row.source.fileId === selectedSource)
		&& ((chosen !== 'warnings' && blocked(row)) || (chosen !== 'errors' && row.outcome === 'pending' && warning(row)))));
	function showOptions() {
		chosen = scope;
		selectedSource = source;
		format = 'xlsx';
		options = true;
	}
	function download() {
		options = false;
		void importer.downloadSelection(custom, format);
	}
	const busy = $derived(importer.busy || importer.transferring || Boolean(importer.error));
</script>

{#if selected.length || importer.corrections.length || importer.correctionError}
	<section class="card resolve">
		<h3>{$t(scope === 'warnings' ? 'guided.checkWarnings' : 'guided.fix')}</h3>
		{#if importer.corrections.length}
			<p>{$t('guided.reviewChanges')}</p>
			{#each importer.corrections as part (part.file.fileId)}
				<p class="break-words"><strong>{part.file.fileName}</strong> · {$t('guided.edits', { count: part.changed, total: part.rows.length })}</p>
			{/each}
			<div class="end flex-wrap">
				<button type="button" class="link" disabled={busy} onclick={() => importer.discardCorrections()}>{$t('common.cancel')}</button>
				<button type="button" class="btn" disabled={busy} data-testid="import-apply" onclick={() => importer.applyCorrections()}>{$t('guided.apply')}</button>
			</div>
		{:else}
			<p>{$t(scope === 'warnings' ? 'guided.warnHint' : 'guided.fixHint')}</p>
			<div class="splitDownload">
				<button type="button" class="btn" data-testid="import-download-issues" disabled={busy || !selected.length} onclick={() => importer.downloadSelection(selected, 'xlsx')}>
					<Download size={17} />{$t('guided.downloadRows', { amount: amount(selected.length, 'row') })}
				</button>
				<button type="button" class="btn" aria-label={$t('guided.options')} disabled={busy} data-testid="import-options" onclick={showOptions}><ChevronDown size={17} /></button>
			</div>
			<button type="button" class="btn plain" data-testid="import-open-corrections" onclick={openCorrections} disabled={busy}>
				<FileUp size={17} />{$t('guided.reupload')}
			</button>
			<small class="centred">{files.get(source)?.fileName ?? $t('guided.allFiles')} · {$t(`guided.${scope}`)} · XLSX</small>
			<ImportDialog bind:open={options} title={$t('guided.downloadTitle')}>
				<p>{$t('guided.instructions')}</p>
				<label class="setting">{$t('guided.include')}
					<SelectField bind:value={chosen}>
						<option value="errors">{$t('guided.errors')}</option>
						<option value="warnings">{$t('guided.warnings')}</option>
						<option value="both">{$t('guided.both')}</option>
					</SelectField>
				</label>
				<label class="setting">{$t('guided.source')}
					<SelectField bind:value={selectedSource}>
						<option value="">{$t('guided.allFiles')}</option>
						{#each [...files.values()] as file (file.fileId)}<option value={file.fileId}>{file.fileName}</option>{/each}
					</SelectField>
				</label>
				<label class="setting">{$t('guided.format')}
					<SelectField bind:value={format}><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV</option></SelectField>
				</label>
				<div class="end">
					<button type="button" class="btn plain" onclick={() => options = false}>{$t('common.cancel')}</button>
					<button type="button" class="btn" disabled={busy || !custom.length} onclick={download}>
						<Download size={17} />{$t('guided.downloadRows', { amount: amount(custom.length, 'row') })}
					</button>
				</div>
			</ImportDialog>
		{/if}
		{#if importer.transferring}<p role="status">{$t('durableImport.loading')}</p>{/if}
		{#if importer.correctionError}<p role="alert" class="textError">{importer.correctionError}</p>{/if}
	</section>
{:else}
	<section class="card"><h3 class="row good"><CheckCircle2 size={17} />{$t('guided.checked')}</h3><p>{$t('guided.clean')}</p></section>
{/if}
