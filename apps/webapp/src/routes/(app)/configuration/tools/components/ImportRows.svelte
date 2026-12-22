<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ImportDetail, ImportRow } from '../application/import-review';
	import type { DataImportState } from '../import-state.svelte';
	import InfiniteList from '$lib/components/ui/InfiniteList.svelte';
	import { locale, t } from '$lib/i18n';
	import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck, Download, FileSpreadsheet, Info, Plus, Users, X } from '$lib/icons';
	import { getImportTypeDefinition } from '$lib/import/catalog/import-types';
	import { activeRows, blocked, latestFiles, missingClass, reviewCounts, rowLabel, warning } from '../application/import-review';
	import ImportCorrections from './ImportCorrections.svelte';
	import ImportDialog from './ImportDialog.svelte';
	import ImportResolution from './ImportResolution.svelte';
	import ImportSearch from './ImportSearch.svelte';

	const { detail, importState, review, results, student, amount, settings, footer, addFiles, showReports, openCorrections }: {
		detail: ImportDetail;
		importState: DataImportState;
		review: boolean;
		results: boolean;
		student: boolean;
		amount: (n: number, unit?: 'file' | 'row') => string;
		settings: Snippet;
		footer: Snippet;
		addFiles: () => void;
		showReports: () => void;
		openCorrections: () => void;
	} = $props();
	let count = $state(40);
	let query = $state('');
	let inspected = $state<ImportRow>();
	let inspecting = $state(false);
	let source = $state('');
	let filter = $state('');
	let records = $state<HTMLDivElement>();
	const files = $derived(latestFiles(detail));
	const all = $derived(activeRows(detail).sort((a, b) => a.source.row - b.source.row || a.source.fileId.localeCompare(b.source.fileId)));
	const rows = $derived(all.filter(row => !source || row.source.fileId === source));
	const totals = $derived(reviewCounts(rows));
	const selected = $derived(filter || (review && totals.errors ? 'error' : 'all'));
	const running = $derived(detail.batch.state === 'running');
	const done = $derived(detail.batch.state === 'completed');
	const unassigned = $derived(rows.filter(missingClass).length);
	const decisions = $derived(rows.filter(row => results ? row.outcome === 'created' || row.outcome === 'updated' : row.outcome === 'pending'));
	const created = $derived(decisions.filter(row => action(row) === 'create').length);
	const updated = $derived(decisions.filter(row => action(row) === 'update').length);
	// Polls refresh counts only. The per-row snapshot can be several polls old.
	const changes = $derived([
		[results ? 'durableImport.outcome.created' : 'guided.create', running ? detail.counts.created ?? 0 : created],
		[results ? 'durableImport.outcome.updated' : 'guided.update', running ? detail.counts.updated ?? 0 : updated],
		['guided.same', running ? (detail.counts.skipped ?? 0) + (detail.counts.unchanged ?? 0) : totals.unchanged],
	] as [string, number][]);
	const choices = $derived([
		['all', rows.length, 'guided.all'],
		...(!review ? [['create', created, changes[0][0]], ['update', updated, changes[1][0]], ['same', totals.unchanged, 'guided.same']] : []),
		['error', totals.errors, 'guided.errors'],
		['warn', totals.warnings, 'guided.warnings'],
		...(review ? [['ready', totals.ready, 'guided.ready'], ['same', totals.unchanged, 'guided.same']] : []),
		['imported', !results ? rows.filter(row => action(row) === 'imported').length : 0, 'durableImport.imported'],
		['cancelled', rows.filter(row => row.outcome === 'cancelled').length, 'durableImport.outcome.cancelled'],
	] as [string, number, string][]);
	function action(row: ImportRow) {
		if (blocked(row))
			return 'error';
		if (row.outcome === 'pending')
			return row.current ? 'update' : 'create';
		if (row.outcome === 'created')
			return results ? 'create' : 'imported';
		if (row.outcome === 'updated')
			return results ? 'update' : 'imported';
		return row.outcome === 'cancelled' ? 'cancelled' : 'same';
	}
	const filtered = $derived(rows.filter((row) => {
		const text = query.trim().toLowerCase();
		if (text && ![rowLabel(row), ...Object.values(row.values), row.source.row].join(' ').toLowerCase().includes(text))
			return false;
		switch (selected) {
			case 'all': return true;
			case 'warn': return warning(row);
			case 'ready': return row.outcome === 'pending';
			default: return action(row) === selected;
		}
	}));
	function restart() {
		count = 40;
		records?.scrollTo(0, 0);
	}
	function selectFile(id: string) {
		source = source === id ? '' : id;
		reset();
	}
	function inspect(row: ImportRow) {
		inspected = row;
		inspecting = true;
	}
	function reset(next = '') {
		filter = next;
		query = '';
		restart();
	}
	const hints: Record<string, string> = {
		IMPORT_CLASS_CAPACITY_CONFLICT: 'guided.issue.CLASS_CAPACITY_CONFLICT',
		IMPORT_AMOUNT_INVALID: 'guided.issue.AMOUNT_INVALID',
		IMPORT_BILLING_REQUIRED: 'guided.issue.BILLING_REQUIRED',
		IMPORT_BIRTH_DATE_FUTURE: 'guided.issue.BIRTH_DATE_FUTURE',
		IMPORT_BOOLEAN_INVALID: 'guided.issue.BOOLEAN_INVALID',
		IMPORT_CHARGE_REQUIRED: 'guided.issue.CHARGE_REQUIRED',
		IMPORT_COMPLETE_COLLECTION_REVIEW_REQUIRED: 'guided.issue.COMPLETE_COLLECTION_REVIEW_REQUIRED',
		IMPORT_DEPENDENCY_BLOCKED: 'guided.issue.DEPENDENCY_BLOCKED',
		IMPORT_DUPLICATE_TARGET: 'guided.issue.DUPLICATE_TARGET',
		IMPORT_ENROLLMENT_CLOSE_WORKFLOW_REQUIRED: 'guided.issue.ENROLLMENT_CLOSE_WORKFLOW_REQUIRED',
		IMPORT_FINANCIAL_ADJUSTMENT_REQUIRED: 'guided.issue.FINANCIAL_ADJUSTMENT_REQUIRED',
		IMPORT_FINANCIAL_REVERSAL_REQUIRED: 'guided.issue.FINANCIAL_REVERSAL_REQUIRED',
		IMPORT_HUMAN_STAFF_REQUIRED: 'guided.issue.HUMAN_STAFF_REQUIRED',
		IMPORT_IDENTIFIER_IMMUTABLE: 'guided.issue.IDENTIFIER_IMMUTABLE',
		IMPORT_IDENTITY_CONFLICT: 'guided.issue.IDENTITY_CONFLICT',
		IMPORT_INACTIVE_REFERENCE: 'guided.issue.INACTIVE_REFERENCE',
		IMPORT_IS_OFFERED_REQUIRED: 'guided.issue.IS_OFFERED_REQUIRED',
		IMPORT_JSON_INVALID: 'guided.issue.JSON_INVALID',
		IMPORT_MATCH_AMBIGUOUS: 'guided.issue.MATCH_AMBIGUOUS',
		IMPORT_NUMBER_INVALID: 'guided.issue.NUMBER_INVALID',
		IMPORT_OFFERING_NOT_FOUND: 'guided.issue.OFFERING_NOT_FOUND',
		IMPORT_PAYMENT_FIELDS_REQUIRED: 'guided.issue.PAYMENT_FIELDS_REQUIRED',
		IMPORT_REFERENCE_CONFLICTING: 'guided.issue.REFERENCE_CONFLICTING',
		IMPORT_REFERENCE_SCOPE_REQUIRED: 'guided.issue.REFERENCE_SCOPE_REQUIRED',
		IMPORT_REQUIRED_BLANK: 'guided.issue.REQUIRED_BLANK',
		IMPORT_RESOLUTION_INVALID: 'guided.issue.RESOLUTION_INVALID',
		IMPORT_ROW_ID_DUPLICATE: 'guided.issue.ROW_ID_DUPLICATE',
		IMPORT_ROW_ID_UNKNOWN: 'guided.issue.ROW_ID_UNKNOWN',
		IMPORT_SOURCE_ID_INVALID: 'guided.issue.SOURCE_ID_INVALID',
		IMPORT_TARGET_CHANGED: 'guided.issue.TARGET_CHANGED',
		IMPORT_TARGET_RESTRICTED_OR_MISSING: 'guided.issue.TARGET_RESTRICTED_OR_MISSING',
		IMPORT_TRANSIENT_FAILURE: 'guided.issue.TRANSIENT_FAILURE',
		IMPORT_VALUE_INVALID: 'guided.issue.VALUE_INVALID',
		IMPORT_YEAR_INVALID: 'guided.issue.YEAR_INVALID',
		IMPORT_REFERENCE_UNRESOLVED: 'guided.unknown',
		IMPORT_REFERENCE_AMBIGUOUS: 'guided.ambiguous',
		IMPORT_TARGET_DECISION_REQUIRED: 'guided.decision',
		IMPORT_ENROLLMENT_DATE_REQUIRED: 'guided.dateRequired',
		IMPORT_BIRTH_DATE_REVIEW: 'guided.birthDate',
		IMPORT_COLUMN_UNSUPPORTED: 'guided.unsupported',
		IMPORT_ON_EXISTING_INVALID: 'guided.badMode',
		IMPORT_DATE_FORMAT: 'guided.badDate',
		IMPORT_DATE_INVALID: 'guided.badDate',
	};
	const display = (value: unknown) => value === undefined ? $t('durableImport.omitted') : value === null ? $t('durableImport.blank') : typeof value === 'object' ? JSON.stringify(value) : String(value);

	function rowName(row: ImportRow) {
		const v = row.values;
		return [v.first_name, v.last_name].filter(Boolean).join(' ') || String(v.name || v.reference || rowLabel(row));
	}
	function issueLabel(row: ImportRow) {
		const issue = row.issues.find(item => item.severity === 'error') ?? row.issues[0];
		if (issue?.code === 'IMPORT_REFERENCE_UNRESOLVED' && issue.column === 'class_name')
			return $t('guided.unknownClass');
		if (issue?.code === 'IMPORT_ENROLLMENT_DATE_REQUIRED')
			return $t('guided.noDate');
		if (issue)
			return hints[issue.code] ? $t(hints[issue.code]) : $t('guided.attention');
		if (blocked(row))
			return $t(`durableImport.outcome.${row.outcome}`);
		if (missingClass(row))
			return $t('guided.noGroup');
		return String(row.values.class_name || row.values.subject_name || row.values.grade_name || row.values.email || row.values.catalog_service_name || (row.type === 'students' ? row.proposed?.classGroupName : '') || '—');
	}
	function badge(row: ImportRow) {
		if (blocked(row))
			return $t('guided.blocked');
		if (row.outcome === 'pending')
			return $t(row.current ? 'guided.update' : 'guided.create');
		if (row.outcome === 'created' || row.outcome === 'updated')
			return $t(`guided.${row.outcome}`);
		return $t(`durableImport.outcome.${row.outcome}`);
	}
</script>

{#snippet queue()}
	<div class={review ? 'intro' : 'summaryHead'}>
		{#if review}
			<div class="between">
				<h2>{$t(student ? 'guided.review' : 'guided.reviewRows')}</h2>
				<ImportSearch bind:value={query} label={$t(student ? 'guided.searchStudents' : 'guided.searchRows')} oninput={restart} />
			</div>
		{/if}
		{#if source}
			<button type="button" class="link scopeChip" onclick={() => selectFile('')}>{files.get(source)?.fileName}<X size={14} /></button>
		{/if}
		<div class="tabs" role="group" aria-label={$t('durableImport.filter')}>
			{#each choices as [key, n, label] (key)}
				{#if n || key === 'all'}
					<button type="button" class={`tab ${key}`} class:active={selected === key} aria-pressed={selected === key} onclick={() => reset(key)}>
						{$t(label)}<span>{n.toLocaleString($locale)}</span>
					</button>
				{/if}
			{/each}
		</div>
	</div>
	{#if selected === 'error'}
		<div class="callout red"><AlertCircle size={17} />{$t(done ? 'guided.fixHint' : 'guided.errorHint')}</div>
	{:else if selected === 'warn'}
		<div class="callout orange"><Info size={17} />{$t(unassigned && unassigned === totals.warnings ? 'guided.noGroupHint' : 'guided.warnHint')}</div>
	{/if}
	<div class="gridrow colnames">
		<span>{$t('guided.source')}</span><span>{$t(student ? 'guided.person' : 'guided.record')}</span>
		<span>{$t(selected === 'error' ? 'guided.error' : selected === 'warn' ? 'guided.warn' : student ? 'guided.class' : 'guided.detail')}</span>
		<span>{$t(results ? 'guided.result' : 'guided.action')}</span>
	</div>
	<div class="records" bind:this={records} role="region" aria-label={$t('durableImport.filter')}>
		<InfiniteList hasMore={count < filtered.length} showEndSummary={false} onLoadMore={() => count += 40}>
			{#each filtered.slice(0, count) as row, i (row.id)}
				{@const name = rowName(row)}
				{@const Icon = getImportTypeDefinition(row.type).icon}
				{@const error = blocked(row)}
				{@const warn = !error && warning(row)}
				{@const outcome = action(row)}
				{@const column = row.issues.find(issue => issue.severity === 'error')?.column}
				<button type="button" class="gridrow record" data-testid="import-row" title={files.get(row.source.fileId)?.fileName} onclick={() => inspect(row)}>
					<span class="src"><b>{$t('guided.line', { n: row.source.row })}</b><small>{files.get(row.source.fileId)?.fileName}</small></span>
					<span class="student">
						<span class={`person c${i % 4}`} aria-hidden="true">{#if student}{name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}{:else}<Icon size={18} />{/if}</span>
						<span><strong>{name}</strong><small>{String(row.values.identifier || (student ? $t('guided.noId') : $t(getImportTypeDefinition(row.type).labelKey)))}</small></span>
					</span>
					<span class="issue" class:textError={error} class:textWarn={warn}>
						{#if error}<AlertCircle size={16} />{:else if warn}<Info size={16} />{/if}
						<span>{issueLabel(row)}{#if column && row.values[column]}<small>{String(row.values[column])}</small>{/if}</span>
					</span>
					<span class="badge" class:error class:edit={outcome === 'update'} class:same={outcome === 'same' || outcome === 'cancelled'}>
						{#if !error}<CheckCircle2 size={15} />{/if}{badge(row)}
					</span>
					<span class="chev"><ChevronRight size={17} /></span>
				</button>
			{:else}<p class="pad">{$t('guided.empty')}</p>{/each}
		</InfiniteList>
	</div>
	<div class="counter" role="status">
		<span>{$t('guided.shown', { count: Math.min(count, filtered.length), amount: amount(filtered.length) })}</span>
		{#if count < filtered.length}<span>{$t('guided.scroll')} <ChevronDown size={14} /></span>{/if}
	</div>
{/snippet}

{#if review}
	<div class="layout scale">
		<section class="card main">{@render queue()}{@render footer()}</section>
		<aside>
			{#if detail.batch.state === 'validated' || importState.corrections.length}
				<ImportCorrections state={importState} {rows} {amount} preferWarnings={selected === 'warn'} {source} {all} {files} {openCorrections} />
			{/if}
			<section class="card sources">
				<div class="between">
					<h3>{$t('guided.sources')} <span class="tiny">{files.size}</span></h3>
					<button type="button" class="iconBtn" aria-label={$t('guided.add')} onclick={addFiles}><Plus size={17} /></button>
				</div>
				{#each [...files.values()] as file (file.fileId)}
					<button type="button" class="sourceFilter" class:chosen={source === file.fileId} aria-pressed={source === file.fileId} onclick={() => selectFile(file.fileId)}>
						<span class="sheet"><FileSpreadsheet size={24} /></span>
						<span><strong>{file.fileName}</strong><small>{amount(all.filter(row => row.source.fileId === file.fileId).length)} · {$t('guided.version', { n: file.revision })}</small></span>
						{#if source === file.fileId}<X size={16} />{:else}<ChevronRight size={16} />{/if}
					</button>
				{/each}
			</section>
			{@render settings()}
			<button type="button" class="link" data-testid="import-reports" onclick={showReports}><Download size={17} />{$t('durableImport.corrections')}</button>
		</aside>
	</div>
{:else}
	<section class="card main summary">
		<div class="pad result">
			<div class="bigico" class:warn={done && !!totals.errors} class:success={done && !totals.errors}>
				{#if done && totals.errors}<AlertCircle size={28} />{:else if done}<CheckCircle2 size={28} />{:else}<ClipboardCheck size={28} />{/if}
			</div>
			<div>
				<h2>{results ? $t(done ? totals.errors ? 'guided.partial' : 'guided.completed' : `durableImport.status.${detail.batch.state}`) : $t('guided.confirmTitle', { amount: amount(totals.ready) })}</h2>
				<p data-testid="import-outcome-summary">{changes.filter(([,n]) => n).map(([label, n]) => `${label === 'guided.same' ? n : amount(n)} ${$t(label).toLocaleLowerCase($locale)}`).join(' · ')}</p>
			</div>
		</div>
		{#if running}
			<div class="pad" role="status">
				<p>{$t('guided.progress')}</p>
				<strong>{$t('durableImport.background')}</strong>
				<progress class="w-full" max={Math.max(1, rows.length)} value={(detail.counts.created ?? 0) + (detail.counts.updated ?? 0) + (detail.counts.skipped ?? 0) + (detail.counts.unchanged ?? 0)}></progress>
				<p>{Object.entries(detail.counts).filter(([,n]) => n).map(([key, n]) => `${$t(`durableImport.outcome.${key}`)} · ${n}`).join(' · ')}</p>
			</div>
		{:else}
			{#if totals.errors}
				<div class="callout red"><AlertCircle size={17} />{$t(results ? totals.errors === 1 ? 'guided.oneLeft' : 'guided.remain' : totals.errors === 1 ? 'guided.oneError' : 'guided.excluded', { count: totals.errors })}</div>
			{/if}
			{#if totals.warnings}
				<div class="callout orange"><Info size={17} />{$t(unassigned === totals.warnings ? unassigned === 1 ? 'guided.oneWarning' : 'guided.warningSummary' : 'guided.warningCount', { count: totals.warnings })}</div>
			{/if}
			{#if done && student}
				<div class="roster"><Users size={17} />{$t('guided.roster')}<strong>{$t('guided.batchTotal', { count: created + updated, missing: unassigned })}</strong></div>
			{/if}
			{@render queue()}
		{/if}
		{@render footer()}
	</section>
{/if}

{#if inspected}
	{@const row = inspected}
	<ImportDialog bind:open={inspecting} title={rowName(row)}>
		<p>{files.get(row.source.fileId)?.fileName} · {$t('guided.line', { n: row.source.row })}</p>
		{#if missingClass(row)}<div class="callout orange"><Info size={17} />{$t('guided.noClass')}</div>{/if}
		{#each row.issues as issue, index (`${issue.code}:${index}`)}
			{@const reason = hints[issue.code]}
			<div class="callout" class:orange={issue.severity === 'warning'} class:red={issue.severity === 'error'}>
				{#if issue.severity === 'warning'}<Info size={17} />{:else}<AlertCircle size={17} />{/if}
				{reason ? $t(reason) : $t('guided.attention')}
			</div>
			{#if issue.replacementColumns?.length}
				<p class="text-xs">{$t('durableImport.useColumns')} {issue.replacementColumns.join(' / ')}</p>
			{/if}
			{#if review && !importState.corrections.length && !importState.transferring && issue.column && ['IMPORT_TARGET_DECISION_REQUIRED', 'IMPORT_REFERENCE_AMBIGUOUS'].includes(issue.code) && detail.batch.state === 'validated'}
				<ImportResolution {importState} rowId={row.id} field={issue.column} revision={detail.batch.revision} />
			{/if}
		{/each}

		<dl>
			{#if row.type === 'students'}
				<dt>{$t('guided.identifier')}</dt><dd>{String(row.values.identifier || '—')}</dd>
				<dt>{$t('student.class')}</dt><dd>{String(row.values.class_name || row.proposed?.classGroupName || (missingClass(row) ? $t('guided.noGroup') : '—'))}</dd>
				<dt>{$t('guided.enrollmentDate')}</dt><dd>{String(row.values.enrollment_effective_date || detail.batch.enrollmentEffectiveDate || '—')}</dd>
			{:else}
				{#each Object.entries(row.values) as [field, value] (field)}
					{#if value && field !== 'row_id'}<dt>{field}</dt><dd>{display(value)}</dd>{/if}
				{/each}
			{/if}
		</dl>
		{#if blocked(row) && review}<p>{$t('guided.fixHint')}</p>{/if}
		<details class="mt-3">
			<summary class="cursor-pointer">{$t('durableImport.inspect')}</summary>
			<p>{badge(row)} · {$t('durableImport.mode')} {row.effectiveMode}</p>
			{#each row.issues as issue, i (i)}<p class="break-words text-xs">{issue.code} · {issue.column ?? ''}</p>{/each}
			<p class="my-2 break-all text-xs">{$t('durableImport.target')} · {row.current ? row.targetId : $t('durableImport.newRecord')}</p>
			{#if row.current || row.proposed}
				<table class="ui-entry-table my-2 w-full table-fixed break-all text-xs"><thead><tr><th class="p-1">{$t('durableImport.field')}</th><th class="p-1">{$t('durableImport.current')}</th><th class="p-1">{$t('durableImport.resulting')}</th></tr></thead><tbody>{#each [...new Set([...Object.keys(row.current ?? {}), ...Object.keys(row.proposed ?? {})])] as key (key)}<tr class="border-t"><th class="p-1 font-normal">{key}</th><td class="max-w-56 break-words p-1">{display(row.current?.[key])}</td><td class="max-w-56 break-words p-1">{display(row.proposed?.[key])}</td></tr>{/each}</tbody></table>
			{/if}
			<h3>{$t('durableImport.imported')}</h3>
			<dl>{#each Object.entries(row.raw) as [key, value] (key)}<dt>{key}</dt><dd>{display(value)}</dd>{/each}</dl>
		</details>
		<div class="end">
			<button type="button" class="btn plain" onclick={() => inspecting = false}>{$t('common.close')}</button>
			{#if review && (blocked(row) || (row.outcome === 'pending' && warning(row)))}
				<button type="button" class="btn" disabled={importState.busy || importState.transferring} data-testid="import-one" onclick={() => importState.downloadSelection([row], 'xlsx')}>
					<Download size={17} />{$t('guided.one')}
				</button>
			{/if}
		</div>
	</ImportDialog>
{/if}
