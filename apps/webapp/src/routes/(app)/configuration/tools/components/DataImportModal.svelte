<script lang="ts">
	import type { ImportTypeKey } from '$lib/import/catalog/types';
	import type { ImportMode } from '../import-state.svelte';
	import type { ImportWorkflowStep } from '../lib/tools-workflow';
	import { base } from '$app/paths';
	import { page as route } from '$app/stores';
	import { academicContext } from '$lib/academic/context.svelte';
	import { authSession } from '$lib/auth/session.svelte';
	import Button from '$lib/components/ui/button/button.svelte';
	import DataState from '$lib/components/ui/DataState.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import InfiniteList from '$lib/components/ui/InfiniteList.svelte';
	import SelectField from '$lib/components/ui/SelectField.svelte';
	import TaskSteps from '$lib/components/ui/TaskSteps.svelte';
	import { locale, t } from '$lib/i18n';
	import { AlertCircle, ArrowLeft, ArrowRight, CalendarDays, Check, CloudUpload, Download, FileSpreadsheet, FileUp, FolderOpen, History, Info, PencilLine, Plus, School, X } from '$lib/icons';
	import { getImportTypeDefinition } from '$lib/import/catalog/import-types';
	import { getDirtyWork } from '$lib/interaction/dirty-work.svelte';
	import { onDestroy, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { activeRows, latestFiles, reviewCounts } from '../application/import-review';
	import { canonicalImportStep, IMPORT_WORKFLOW_STEPS, retainsImportDraft } from '../lib/tools-workflow';
	import { getToolsPageState } from '../tools-page.svelte';
	import ImportCatalog from './ImportCatalog.svelte';
	import ImportDialog from './ImportDialog.svelte';
	import ImportRows from './ImportRows.svelte';
	import ImportSearch from './ImportSearch.svelte';
	import './guided-import.css';

	let { open = $bindable(false), step = 'settings', importType = 'students', onStepChange, onInvalidStep }: {
		open?: boolean;
		step?: string;
		importType?: ImportTypeKey;
		onStepChange?: (step: ImportWorkflowStep) => void;
		onInvalidStep?: (step: ImportWorkflowStep) => void;
	} = $props();
	const page = getToolsPageState();
	const importState = page.importState;
	const dirtyWork = getDirtyWork();
	let yearId = $state('');
	let mode = $state<ImportMode>('M');
	let effectiveDate = $state('');
	let pendingUploads = $state<File[]>([]);
	let query = $state('');
	let editor = $state(false);
	let uploadCorrections = $state(false);
	let reports = $state(false);
	let editMode = $state<ImportMode>('M');
	let editYear = $state('');
	let editDate = $state('');
	let heading = $state<HTMLHeadingElement>();
	const rowCounts = new SvelteMap<File, number>();
	let notice = $state('');
	let settingsIdentity: string | undefined;
	let settingsBaseline = $state('');
	let previousScope = '';
	let previousTarget: string | null = null;
	const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	function dateLabel(value: string) {
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? $t('dataState.unavailable') : new Intl.DateTimeFormat($locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(date);
	}
	const detail = $derived(importState.detail);
	const stage = $derived(canonicalImportStep(step));
	const files = $derived(detail ? [...latestFiles(detail).values()] : []);
	const running = $derived(detail?.batch.state === 'running');
	const finished = $derived(detail && ['completed', 'cancelled'].includes(detail.batch.state));
	const busy = $derived(importState.busy || importState.transferring);
	const totals = $derived(reviewCounts(detail ? activeRows(detail) : []));
	const settingsDirty = $derived(open && settingsBaseline !== '' && draftSignature() !== settingsBaseline);
	const dirty = $derived(settingsDirty || pendingUploads.length > 0 || importState.corrections.length > 0);
	const typeLabel = (key: ImportTypeKey) => $t(key === 'teacher_assignments' ? 'guided.assignments' : getImportTypeDefinition(key).labelKey);
	const selectedType = $derived(files[0]?.type ?? importType);
	const stages = $derived(IMPORT_WORKFLOW_STEPS.map(key => ({
		key,
		label: $t(`durableImport.stage.${key}`),
		disabled: busy || key === stage || (key !== 'settings' && (running || finished
			? key !== 'results'
			: key === 'results' || (key === 'execution' && (!importState.canExecute || dirty || stage !== 'preview'))
				|| (key === 'preview' && (detail?.batch.state !== 'validated' || dirty))
				|| stage === 'settings' || stage === 'history')),
	})));
	const workingStatus = $derived(stage === 'history' || stage === 'settings' ? 'ready' : detail && importState.readStatus === 'error' ? 'ready' : importState.readStatus);

	function draftSignature() {
		return JSON.stringify([yearId, mode, effectiveDate]);
	}

	function leave(change: () => void) {
		if (busy)
			return;
		const proceed = () => {
			resetDraft();
			change();
		};
		if (dirtyWork && dirty)
			dirtyWork.request(proceed);
		else proceed();
	}

	function catalog() {
		leave(() => page.selectImportBatch(null, 'settings'));
	}

	function selectType(type: ImportTypeKey, fresh = false) {
		const id = fresh ? null : importState.drafts.get(type) ?? null;
		page.selectImportBatch(id, id ? 'preview' : 'files', type);
	}

	function chooseStep(next: string) {
		if (busy)
			return;
		if (next === 'settings')
			return catalog();
		if (next === 'history')
			return leave(() => onStepChange?.('history'));
		if (importState.corrections.length)
			return leave(() => onStepChange?.(canonicalImportStep(next)));
		onStepChange?.(canonicalImportStep(next));
	}

	function chooseBatch(id: string | null) {
		if (!id)
			return catalog();
		const batch = importState.history.find(item => item.id === id);
		page.selectImportBatch(id, batch?.state === 'draft' ? 'files' : batch?.state === 'validated' ? 'preview' : 'results');
	}

	function addFiles(files: FileList | null) {
		if (!files || busy || running || finished)
			return;
		notice = '';
		for (const file of Array.from(files)) {
			if (!/\.(?:csv|xlsx)$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
				notice = $t('durableImport.fileLimit');
				continue;
			}
			if (!pendingUploads.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) {
				pendingUploads.push(file);
				void import('../adapters/import-workbook').then(module => module.countSourceRows(file)).then((n) => {
					if (pendingUploads.includes(file))
						rowCounts.set(file, n);
				}).catch(() => {
				// The server can still process files the local counter cannot read.
				});
			}
		}
	}

	async function verify() {
		if (busy || !yearId || running || finished || importState.error)
			return;
		notice = '';
		const type = selectedType;
		const existing = detail?.batch.id;
		const batch = detail?.batch ?? await importState.create(yearId, mode, effectiveDate);
		if (!batch)
			return;
		if (!existing)
			settingsBaseline = draftSignature();
		let next: ImportWorkflowStep = 'files';
		try {
			if (importState.savedRefreshFailed)
				return;
			if (existing && settingsDirty) {
				if (!await importState.settings(mode, effectiveDate))
					return;
				settingsBaseline = draftSignature();
				if (importState.savedRefreshFailed)
					return;
			}
			for (const file of [...pendingUploads]) {
				if (!await importState.submit(file, type))
					return;
				pendingUploads = pendingUploads.filter(item => item !== file);
				if (importState.savedRefreshFailed)
					return;
			}
			if (await importState.validate())
				next = 'preview';
		}
		finally {
			if (open && importState.detail?.batch.id === batch.id) {
				if (!existing)
					page.selectImportBatch(batch.id, next, type);
				else if (next === 'preview')
					onStepChange?.(next);
			}
		}
	}

	async function confirm() {
		if (!dirty && await importState.confirm())
			onStepChange?.('results');
	}

	async function retry() {
		if (await importState.retry())
			onStepChange?.('preview');
	}

	$effect(() => {
		const scope = JSON.stringify([authSession.schoolId, authSession.subjectId, authSession.userId, academicContext.yearId, academicContext.scopeGeneration, authSession.grants]);
		const batchId = page.modals.target;
		if (!open || !authSession.schoolId || !authSession.subjectId) {
			importState.disconnect();
			editor = reports = uploadCorrections = false;
			query = '';
			pendingUploads = [];
			return;
		}
		untrack(() => {
			if (previousScope !== scope || (batchId !== importState.detail?.batch.id && previousTarget !== batchId))
				pendingUploads = [];
			previousScope = scope;
			previousTarget = batchId;
			void importState.connect(batchId, scope);
		});
		return () => importState.disconnect();
	});

	$effect(() => {
		if (!open || busy || stage === 'settings' || stage === 'history' || workingStatus !== 'ready')
			return;
		if (!page.modals.target) {
			if (stage !== 'files')
				onInvalidStep?.('settings');
			return;
		}
		if (!detail || importState.error)
			return;
		const expected = running || finished
			? 'results'
			: stage === 'results'
			? 'preview'
			: stage === 'execution' && !importState.canExecute
			? 'preview'
			: stage === 'preview' && !importState.corrections.length && detail.batch.state === 'draft' ? 'files' : stage;
		if (stage !== expected)
			onInvalidStep?.(expected);
	});

	$effect(() => {
		const batch = detail?.batch;
		const identity = JSON.stringify([open, authSession.schoolId, academicContext.scopeGeneration, importType, batch?.id]);
		const year = batch?.academicYearId ?? academicContext.yearId;
		const incoming = JSON.stringify([year, batch?.defaultOnExisting ?? 'M', batch?.enrollmentEffectiveDate ?? '']);
		untrack(() => {
			if (identity !== settingsIdentity || !settingsBaseline || draftSignature() === settingsBaseline) {
				yearId = year;
				mode = batch?.defaultOnExisting ?? 'M';
				effectiveDate = batch?.enrollmentEffectiveDate ?? '';
				settingsBaseline = incoming;
			}
			settingsIdentity = identity;
		});
	});

	const actor = $derived(authSession.accountActor);
	const school = $derived(authSession.school?.shortName?.trim() || authSession.activeStaffMembership?.schoolShortName || authSession.activeStaffMembership?.schoolName);
	const year = $derived(academicContext.years.find(item => item.id === yearId)?.label ?? '');
	const student = $derived(selectedType === 'students');
	const title = $derived(stage === 'settings' ? $t('import.card.title') : stage === 'history' ? $t('durableImport.history') : student ? $t('guided.title') : $t('guided.other', { type: typeLabel(selectedType) }));
	const sourceCount = $derived(files.length + pendingUploads.length);
	const rowCount = $derived((detail ? activeRows(detail).length : 0) + pendingUploads.reduce((n, f) => n + (rowCounts.get(f) ?? 0), 0));
	const canCheck = $derived(!busy && !!yearId && sourceCount && !importState.error && (!page.modals.target || detail));

	function amount(n: number, unit: 'file' | 'row' | undefined = undefined) {
		const plural = new Intl.PluralRules($locale).select(n) !== 'one';
		const key = unit === 'file' ? plural ? 'files' : 'file' : unit === 'row' || !student ? plural ? 'manyRows' : 'oneRow' : plural ? 'studentsUnit' : 'student';
		return `${n.toLocaleString($locale)} ${$t(`guided.${key}`)}`;
	}
	function resetDraft() {
		pendingUploads = [];
		notice = '';
		settingsBaseline = '';
		importState.discardCorrections();
	}
	const unregister = dirtyWork?.register({
		retainsDraft: destination => retainsImportDraft($route.url, destination),
		isDirty: () => open && dirty,
		discard: resetDraft,
	});
	onDestroy(() => unregister?.());

	$effect(() => {
		if (open && heading && stage) {
			const element = heading;
			element.closest('[role="dialog"]')?.scrollTo(0, 0);
			element.focus({ preventScroll: true });
			if (stage === 'settings')
				query = '';
		}
	});
	$effect(() => {
		for (const file of rowCounts.keys()) {
			if (!pendingUploads.includes(file))
				rowCounts.delete(file);
		}
	});
	function openCorrections() {
		uploadCorrections = true;
	}
	function receiveCorrections(input: HTMLInputElement) {
		const list = Array.from(input.files ?? []);
		input.value = '';
		if (!list.length)
			return;
		uploadCorrections = false;
		void importState.prepareCorrections(list);
	}
	function openSettings() {
		editYear = yearId;
		editMode = mode;
		editDate = effectiveDate;
		editor = true;
	}
	async function applySettings() {
		editor = false;
		mode = editMode;
		yearId = editYear;
		effectiveDate = editDate;
		if (stage === 'preview' && settingsDirty)
			await verify();
	}
</script>

{#snippet settings()}
	<section class="card settings">
		<div class="between">
			<h3>{$t('guided.settings')}</h3>
			<button type="button" data-testid="import-edit-settings" class="iconBtn" aria-label={$t('guided.edit')} disabled={busy || !!importState.corrections.length} onclick={openSettings}><PencilLine size={17} /></button>
		</div>
		<small>{$t(student ? 'guided.existing' : 'durableImport.mode')}</small>
		<div>{$t(mode === 'M' ? 'guided.merge' : mode === 'S' ? 'durableImport.skip' : 'durableImport.overwrite')}</div>
		{#if student}
			<small>{$t('guided.date')}</small>
			<div>{effectiveDate ? new Date(`${effectiveDate}T00:00:00`).toLocaleDateString($locale) : $t('guided.none')}</div>
		{:else}
			<small>{$t('guided.before')}</small>
			<div>{$t(`guided.hint.${selectedType}`)}</div>
		{/if}
	</section>
{/snippet}

{#snippet footer()}
	<div class="footer" class:uploadFoot={stage === 'files'}>
		{#if stage === 'files'}
			<button type="button" class="link muted" disabled={busy} onclick={catalog}><ArrowLeft size={17} />{$t('guided.back')}</button>
			<span class="muted">{amount(sourceCount, 'file')}{#if pendingUploads.every(file => rowCounts.has(file))}{` · ${amount(rowCount)}`}{/if}</span>
			<button type="button" class="btn" disabled={!canCheck} data-testid="import-upload" onclick={verify}>{$t(busy ? 'durableImport.saving' : 'guided.verify')}<ArrowRight size={17} /></button>
		{:else if stage === 'preview'}
			<button type="button" class="link muted" disabled={busy} onclick={() => chooseStep('files')}><ArrowLeft size={17} />{$t('guided.back')}</button>
			{#if importState.previewStale || detail?.batch.state === 'draft' || settingsDirty}
				<button type="button" class="btn" disabled={busy || !!importState.corrections.length} data-testid="import-validate" onclick={verify}>{$t('durableImport.validate')}</button>
			{:else if !totals.ready && totals.errors}
				<button type="button" class="btn" disabled={busy || dirty} onclick={openCorrections}>{$t('guided.reupload')}</button>
			{:else}
				<button type="button" class="btn" data-testid="import-continue" disabled={busy || dirty || !importState.canExecute} onclick={() => chooseStep('execution')}>{$t('guided.proceed', { amount: amount(totals.ready) })}<ArrowRight size={17} /></button>
			{/if}
		{:else if stage === 'execution'}
			<button type="button" class="link" disabled={busy} onclick={() => chooseStep('preview')}><ArrowLeft size={17} />{$t('guided.backReview')}</button>
			<button type="button" class="btn" disabled={busy || !importState.canExecute || dirty} data-testid="import-confirm" onclick={confirm}><Check size={17} />{$t('guided.execute', { amount: amount(totals.ready) })}</button>
		{:else if stage === 'results'}
			{#if running}
				<button type="button" class="link" onclick={() => importState.refresh()} disabled={busy}>{$t('durableImport.refresh')}</button>
				<button type="button" class="btn plain" disabled={busy} onclick={() => importState.cancel()}>{$t('durableImport.stop')}</button>
			{:else}
				<button type="button" class="link" onclick={() => reports = true}><Download size={17} />{$t('guided.report')}</button>
				{#if detail?.batch.state === 'completed' && totals.errors}
					<button type="button" class="btn" disabled={busy || dirty} data-testid="import-retry" onclick={retry}>{$t(totals.errors === 1 ? 'guided.retryOne' : 'guided.retryMany', { count: totals.errors })}<ArrowRight size={17} /></button>
				{:else}
					<button type="button" class="btn" disabled={busy} data-testid="import-new" onclick={catalog}><Plus size={17} />{$t('guided.new')}</button>
				{/if}
			{/if}
		{/if}
	</div>
{/snippet}

<Dialog.Root {open} onOpenChange={(next) => {
	if (!next)
		leave(() => open = false);
}}>
	<Dialog.Content data-testid="form-modal" class="import-canvas inset-0 block h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 rounded-none border-0 p-0" onOpenAutoFocus={(event) => {
		event.preventDefault();
		heading?.focus();
	}}>
		<Dialog.Title class="sr-only">{title}</Dialog.Title>
		<div class="guided-import" data-testid="data-import-modal">
			<header>
				<div class="top">
					<div class="row">
						<button type="button" aria-label={$t('common.close')} title={$t('common.close')} disabled={busy} onclick={() => leave(() => open = false)}>
							<img class="logo" src={`${base}/brand/edaya-horizontal-couleur.svg`} alt="edaya" />
						</button>
						<span class="divider"></span>
						<div class="row school"><School size={19} />{school}</div>
					</div>
					{#if actor}
						<div class="row menu"><div class="identity"><b>{actor.name}</b><small>{$t(actor.subtitleKey)}</small></div><span class="user">{actor.initials}</span></div>
					{/if}
				</div>
			</header>
			<div class="wrap">
				<div class="heading" class:catalogHead={stage === 'settings'}>
					<div>
						<h1 tabindex="-1" bind:this={heading}>{title}</h1>
						<div class="muted row"><CalendarDays size={16} />{$t('durableImport.year')} {year.replace('—', '–')}</div>
					</div>
					{#if stage === 'settings'}
						<ImportSearch bind:value={query} label={$t('guided.searchTypes')} />
					{:else if stage === 'history'}
						<button type="button" class="btn plain" onclick={catalog}><ArrowLeft size={17} />{$t('guided.back')}</button>
					{:else}
						<button type="button" class="btn plain" aria-label={$t('guided.history')} data-testid="import-history" disabled={busy} onclick={() => chooseStep('history')}><History size={17} />{$t('guided.history')}</button>
					{/if}
				</div>
				{#if stage !== 'history'}
					<TaskSteps guided label={$t('durableImport.stages')} steps={stages} current={stage} onSelect={chooseStep} />
				{/if}
				{#if notice || importState.mutationError}
					<div class="feedback danger" role="alert"><AlertCircle size={17} />{notice || importState.mutationError}</div>
				{/if}
				{#if importState.savedRefreshFailed}<p role="status">{$t('mutation.savedRefreshFailed')}</p>{/if}
				{#if detail && importState.error}<div role="alert" class="feedback danger">{importState.error}<Button variant="outline" onclick={() => importState.refresh()}>{$t('dataState.retry')}</Button></div>{/if}
				<DataState status={workingStatus} errorMessage={importState.error} onRetry={() => { void importState.refresh(); }}>
					{#if stage === 'settings'}
						<ImportCatalog {query} allowed={page.allowedImportTabs} select={selectType} resumed={key => importState.drafts.has(key)} {busy} />
					{:else if stage === 'files'}
						<div class="layout">
							<div class="card main">
								<div class="pad">
									<h2>{student ? $t('guided.studentFiles') : `${$t('durableImport.files')} · ${typeLabel(selectedType)}`}</h2>
									<p>{$t('guided.uploadHint')}</p>
									<div class="drop filePicker">
										<div class="bigico"><CloudUpload size={30} /></div>
										<h3>{$t('guided.drop')}</h3>
										<p>{$t('guided.formats')}</p>
										<span class="btn"><FolderOpen size={17} />{$t('guided.select')}</span>
										<input data-testid="import-file-input" aria-label={$t('guided.select')} type="file" accept=".csv,.xlsx" multiple disabled={busy || running || Boolean(finished)}
											onchange={(event) => {
												addFiles(event.currentTarget.files);
												event.currentTarget.value = '';
											}} />
									</div>
									{#each files as file (file.fileId)}
										<div class="fileline"><div class="file"><span class="sheet"><FileSpreadsheet size={24} /></span><div><strong>{file.fileName}</strong><small>{$t('guided.version', { n: file.revision })}</small></div></div></div>
									{/each}
									{#each pendingUploads as file (file)}
										<div class="fileline">
											<div class="file"><span class="sheet"><FileSpreadsheet size={24} /></span><div><strong>{file.name}</strong><small>{rowCounts.has(file) ? amount(rowCounts.get(file)!) : `${file.size.toLocaleString($locale)} B`}</small></div></div>
											<button type="button" class="iconBtn" aria-label={`${$t('guided.remove')} ${file.name}`} disabled={busy} onclick={() => pendingUploads = pendingUploads.filter(item => item !== file)}><X size={17} /></button>
										</div>
									{/each}
								</div>
								{@render footer()}
							</div>
							<aside>
								<section class="card pad">
									<h3>{$t('guided.templates')} · {typeLabel(selectedType)}</h3>
									<p>{$t(student ? 'guided.required' : 'guided.useTemplate')}</p>
									<div class="actions">
										<button type="button" class="link" data-testid="import-template-xlsx" onclick={() => importState.template(selectedType, 'xlsx')}><Download size={17} />{$t('guided.excel')}</button>
										<button type="button" class="link" onclick={() => importState.template(selectedType, 'csv')}><Download size={17} />{$t('guided.csv')}</button>
									</div>
								</section>
								{@render settings()}
							</aside>
						</div>
					{:else if stage === 'history'}
						<section class="card pad mt-6">
							{#if importState.historyError}<p role="alert">{importState.historyError}</p><Button variant="outline" onclick={() => importState.loadHistory()}>{$t('dataState.retry')}</Button>{/if}
							<InfiniteList hasMore={importState.hasOlder && !importState.historyError} loading={importState.loading} onLoadMore={() => { void importState.moreHistory(); }}>
								<ul class="divide-y">
									{#each importState.history as batch (batch.id)}
										<li><button type="button" class="control-focus flex min-h-12 w-full flex-wrap items-center justify-between gap-2 py-3 text-left text-sm hover:text-primary" onclick={() => chooseBatch(batch.id)}>
											<span>{dateLabel(batch.createdAt)} · {academicContext.years.find(year => year.id === batch.academicYearId)?.label ?? batch.academicYearId}</span>
											<span>{$t(`durableImport.status.${batch.state}`)} · {batch.id.slice(0, 8)}</span>
										</button></li>
									{:else}<li>{$t(importState.loading ? 'durableImport.loading' : 'durableImport.empty')}</li>{/each}
								</ul>
							</InfiniteList>
						</section>
					{:else if detail}
						<section data-testid="import-progress" data-state={detail.batch.state} data-created={detail.counts.created ?? 0} data-blocked={totals.errors}>
							{#if importState.previewStale}<p role="status" class="callout orange">{$t('durableImport.previewStale')}</p>{/if}
							{#key detail.batch.id + stage + detail.batch.revision}
								<ImportRows {importState} {detail} {student} {amount} {settings} {footer} {openCorrections} review={stage === 'preview'} results={stage === 'results'} addFiles={() => chooseStep('files')} showReports={() => reports = true} />
							{/key}
						</section>
					{/if}
				</DataState>
			</div>
		</div>
		<ImportDialog bind:open={uploadCorrections} title={$t('guided.reupload')}>
			<p>{$t('guided.patchHint')}</p>
			<div class="drop filePicker">
				<div class="bigico"><FileUp size={28} /></div>
				<h3>{$t('guided.dropFixes')}</h3>
				<p>{$t('durableImport.fileLimit')}</p>
				<span class="btn"><FolderOpen size={17} />{$t('guided.select')}</span>
				<input type="file" multiple accept=".xlsx,.csv" disabled={busy} data-testid="import-correction-input" aria-label={$t('guided.select')}
					onchange={event => receiveCorrections(event.currentTarget)} />
			</div>
			<div class="callout blue"><Info size={17} />{$t('guided.patchScope')}</div>
		</ImportDialog>
		<ImportDialog bind:open={editor} title={$t('guided.settingsTitle')}>
			<p>{$t('guided.settingsHint')}</p>
			<label class="setting">{$t('durableImport.year')}
				<SelectField bind:value={editYear} disabled={!!detail || busy}>
					{#each academicContext.years as item (item.id)}<option value={item.id}>{item.label}</option>{/each}
				</SelectField>
			</label>
			<label class="setting">{$t(student ? 'guided.existing' : 'durableImport.mode')}
				<SelectField data-testid="import-mode" bind:value={editMode} disabled={busy}>
					<option value="M">{$t('guided.merge')}</option><option value="S">{$t('durableImport.skip')}</option><option value="O">{$t('durableImport.overwrite')}</option>
				</SelectField>
			</label>
			<small>{$t(`durableImport.modeHelp.${editMode}`)}</small>
			{#if student}
				<label class="setting">{$t('guided.date')}<small>{$t('guided.dateHelp')}</small>
					<input data-testid="import-enrollment-date" type="date" bind:value={editDate} disabled={busy} />
				</label>
				<div class="callout blue"><Info size={17} />{$t('guided.hint.students')}</div>
			{/if}
			<button type="button" class="link" disabled={!editYear || busy} onclick={() => importState.export(selectedType, editYear, 'xlsx')}><Download size={17} />{$t('durableImport.exportExisting')}</button>
			<div class="end">
				<button type="button" class="btn plain" data-testid="import-dismiss-settings" onclick={() => editor = false}>{$t('common.cancel')}</button>
				<button type="button" class="btn" disabled={!editYear || busy} onclick={applySettings}>{$t('guided.save')}</button>
			</div>
		</ImportDialog>
		<ImportDialog bind:open={reports} title={$t('durableImport.corrections')}>
			{#each files as file (file.fileId)}
				<div class="fileline">
					<strong>{file.fileName}</strong>
					<button type="button" class="link" data-testid="import-corrections-xlsx" onclick={() => importState.report(file.fileId)}>XLSX</button>
					<button type="button" class="link" onclick={() => importState.report(file.fileId, 'csv')}>CSV</button>
				</div>
			{/each}
		</ImportDialog>
	</Dialog.Content>
</Dialog.Root>
