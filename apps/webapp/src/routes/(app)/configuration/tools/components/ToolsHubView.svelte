<script lang="ts">
	import type {
		TimetableGenerationStep,
	} from '../lib/tools-workflow';
	import { page } from '$app/stores';
	import { authSession } from '$lib/auth/session.svelte';
	import ListPageHeader from '$lib/components/ui/ListPageHeader.svelte';
	import { t } from '$lib/i18n';
	import { ChevronRight } from '$lib/icons';
	import { TOOL_ITEMS } from '$lib/navigation';
	import { filterNavItems } from '$lib/navigation/nav-permissions';
	import {
		IMPORT_TYPE_TABS,
		canonicalImportStep,
		TIMETABLE_GENERATION_STEPS,
		TIMETABLE_SETUP_TABS,
		retainsGenerationDraft,
	} from '../lib/tools-workflow';
	import { getToolsPageState } from '../tools-page.svelte';
	import DataImportPage from './DataImportPage.svelte';
	import SchoolTimetablePage from './SchoolTimetablePage.svelte';

	const toolsPage = getToolsPageState();
	const modals = toolsPage.modals;

	const importStep = $derived(canonicalImportStep(modals.step));
	const importType = $derived(
		IMPORT_TYPE_TABS.includes(modals.tab as (typeof IMPORT_TYPE_TABS)[number])
			? modals.tab as (typeof IMPORT_TYPE_TABS)[number]
			: toolsPage.defaultImportTab,
	);
	const generationStep = $derived(
		TIMETABLE_GENERATION_STEPS.includes(modals.step as TimetableGenerationStep)
			? modals.step as TimetableGenerationStep
			: 'setup',
	);
	const generationTab = $derived(
		TIMETABLE_SETUP_TABS.includes(modals.tab as (typeof TIMETABLE_SETUP_TABS)[number])
			? modals.tab as (typeof TIMETABLE_SETUP_TABS)[number]
			: 'subjects',
	);
	const items = $derived(filterNavItems(TOOL_ITEMS, authSession.grants, { schoolId: authSession.schoolId ?? '' }));
	const descriptions: Record<string, string> = {
		import: 'import.card.description',
		timetable: 'tools.timetablePlanning.card.description',
		assignments: 'tools.teacherAssignments.card.description',
		reconciliation: 'finance.checksDescription',
	};
</script>

{#if modals.active === 'import' && toolsPage.allowedImportTabs.length}
	<DataImportPage
		step={importStep}
		importType={importType}
		onStepChange={step => modals.setStep(step)}
		onInvalidStep={step => toolsPage.replaceWorkflowStep(step)}
	/>
{:else if modals.active === 'generate-timetable' && items.some(item => item.key === 'timetable')}
	<SchoolTimetablePage
		state={toolsPage.planningPage}
		retainsDraft={destination => retainsGenerationDraft($page.url, destination)}
		phase={generationStep}
		setupTab={generationTab}
		onPhaseChange={step => modals.open('generate-timetable', { step, tab: modals.tab ?? 'subjects' })}
		onSetupTabChange={tab => modals.setTab(tab)}
		onInvalidPhase={step => toolsPage.replaceWorkflowStep(step)}
	/>
{:else}
	<ListPageHeader title={$t('tools.title')} description={$t('tools.description')} />
	<nav aria-label={$t('tools.title')} class="divide-y divide-border overflow-hidden rounded-collection border border-border bg-card">
		{#each items as item (item.key)}
			{@const Icon = item.icon}
			<div data-testid={item.key === 'import' ? 'import-pack-generic' : item.key === 'timetable' ? 'timetable-planning-tool' : undefined}>
				<a class="control-focus flex items-center gap-4 p-4 hover:bg-secondary md:p-5" href={item.href}
					data-testid={item.key === 'timetable' ? 'timetable-planning-action' : `${item.key}-action`}>
					{#if Icon}<Icon class="size-5 shrink-0 text-primary" aria-hidden="true" />{/if}
					<div class="flex-1">
						<h2 class="font-display font-semibold">{$t(item.labelKey)}</h2>
						<p class="mt-1 text-sm text-muted-foreground">{$t(descriptions[item.key])}</p>
					</div>
					<ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
				</a>
			</div>
		{/each}
	</nav>
{/if}
