<script lang="ts">
	import { composeDirectoryColumns } from '$lib/composition/directory-columns';
	import { provideCollectionPresentation } from '$lib/list/collection-presentation.svelte';

	provideCollectionPresentation();
	import type { ListEntityTableColumn } from '$lib/list/list-entity-table-types';
	import type { StaffMember } from '$lib/types/school';
	import type { StaffSortColumn } from '../lib/staff-list-filters';
	import { page } from '$app/stores';
	import { directoryQueries } from '$lib/api/performance';
	import PersonAvatar from '$lib/components/school/shared/PersonAvatar.svelte';
	import Button from '$lib/components/ui/button/button.svelte';
	import ListEntityTable from '$lib/components/ui/ListEntityTable.svelte';
	import ListMoreMenu from '$lib/components/ui/ListMoreMenu.svelte';
	import ListPageHeader from '$lib/components/ui/ListPageHeader.svelte';
	import ListSearchField from '$lib/components/ui/ListSearchField.svelte';
	import ListSelectionBar from '$lib/components/ui/ListSelectionBar.svelte';
	import PermissionGate from '$lib/components/ui/PermissionGate.svelte';
	import { t } from '$lib/i18n';
	import { Plus } from '$lib/icons';
	import { loadMatchingCollection } from '$lib/list/list-csv-export';
	import { ListSelectionState } from '$lib/list/list-selection-state.svelte';
	import { useInfiniteList } from '$lib/list/use-infinite-list.svelte';
	import { bindUrlModal, createUrlSyncedModals } from '$lib/modal/modal-state.svelte';
	import { DirectoryColumnsState } from '$lib/smart-components/directory-columns/directory-columns-state.svelte';
	import DirectoryColumnData from '$lib/smart-components/directory-columns/DirectoryColumnData.svelte';
	import { formatStaffRoleLabel } from '$lib/staff/staff-profile-roles';
	import { cn } from '$lib/utils';
	import { cycleStaffListSort } from '../lib/staff-list-filters';
	import { getStaffPageState, SCHOOL_STAFF_PAGE_SIZE } from '../staff-page.svelte';
	import StaffCreateModal from './StaffCreateModal.svelte';

	const { onSelect, selectedId }: {
		onSelect?: (member: StaffMember) => void;
		selectedId?: string;
	} = $props();
	const staffPage = getStaffPageState();
	const classes = $derived(staffPage.classes);
	const selection = new ListSelectionState<StaffMember>();
	const modals = createUrlSyncedModals({ allowed: ['create'], getUrl: () => $page.url });
	$effect(() => {
		modals.hydrate();
	});
	const createOpen = bindUrlModal(modals, 'create');
	const usesFullRoster = $derived(staffPage.usesFullRoster);
	const filtered = $derived(staffPage.filterVisible(usesFullRoster
		? (staffPage.fullRosterStaff.length > 0
			? staffPage.fullRosterStaff
			: staffPage.staff)
		: staffPage.staff));
	const windowed = useInfiniteList(() => filtered, SCHOOL_STAFF_PAGE_SIZE);
	const listTotal = $derived(usesFullRoster ? filtered.length : staffPage.totalStaff);
	const listLoading = $derived(usesFullRoster ? staffPage.loadingFullRoster : staffPage.listLoading);
	const listLoadingMore = $derived(usesFullRoster ? false : staffPage.listLoadingMore);
	const listHasMore = $derived(usesFullRoster ? windowed.hasMore : staffPage.loadedCount < staffPage.totalStaff);
	const listVisible = $derived(usesFullRoster ? windowed.visible : filtered);
	const listVisibleCount = $derived(listVisible.length);
	const selectionPool = $derived([...staffPage.staff, ...staffPage.fullRosterStaff]);
	const directoryColumns = new DirectoryColumnsState(composeDirectoryColumns(), 'staff');
	const columns = $derived<ListEntityTableColumn[]>([
		{ key: 'name', label: $t('people.name'), span: 5, spanInSelectionMode: 4, sortable: true },
		{ key: 'role', label: $t('people.role'), span: 3, sortable: true },
		{ key: 'classes', label: $t('people.classes'), span: 4, sortable: true },
		...directoryColumns.columns(listVisible).filter(extra => !['name', 'role', 'classes'].includes(extra.key)),
	]);
	function classNameFor(classId: string) {
		return classes.find(entry => entry.id === classId)?.name ?? classId;
	}
	function loadMoreStaff() {
		if (usesFullRoster) {
			windowed.loadMore();
			return;
		}
		void staffPage.loadMore();
	}
	function cycleSort(column: StaffSortColumn) {
		const next = cycleStaffListSort(staffPage.filters.values, column);
		staffPage.filters.patch(next);
		staffPage.filters.syncNow();
	}
	function exportValue(row: StaffMember, key: string) {
		return key === 'classes' ? row.classes.map(classId => classNameFor(classId)).join('; ') : undefined;
	}
	async function exportSelected() {
		const rows = selection.resolveSelected(selectionPool);
		if (!rows.length)
			return;
		await directoryColumns.exportCsv('staff-selected.csv', rows, columns, exportValue);
	}
	async function exportMatching() {
		const matching = directoryQueries
			? await staffPage.exportMatches()
			: await loadMatchingCollection({
				isComplete: () => staffPage.fullRosterStaff.length >= staffPage.totalStaff
					|| staffPage.staff.length >= staffPage.totalStaff,
				ensureComplete: () => staffPage.loadFullRoster(),
				current: () => staffPage.filterVisible(staffPage.fullRosterStaff.length > 0
					? staffPage.fullRosterStaff
					: staffPage.staff),
			});
		await directoryColumns.exportCsv('staff.csv', matching, columns, exportValue);
	}
</script>

<div class="animate-fade-in">
	<ListPageHeader
		eyebrow={$t('config.staffDirectory')}
		title={$t('people.staffCount', { n: listTotal })}
	>
		{#snippet search()}
			<ListSearchField
				value={staffPage.filters.values.q}
				oninput={event => staffPage.filters.patch({ q: event.currentTarget.value })}
				onCommit={() => staffPage.filters.syncNow()}
				maxlength={240}
				placeholder={$t('common.search')}
			/>
		{/snippet}
		{#snippet primary()}
			<PermissionGate
				permission="STAFF_MANAGE"
				mode="disable"
				tooltip={$t('staff.permissionCreate')}
			>
				{#snippet children({ disabled, title })}
					<Button
						size="sm"

						{disabled}
						{title}
						onclick={() => modals.open('create')}
					>
						<Plus class="mr-1 h-4 w-4" />
						{$t('staff.addStaff')}
					</Button>
				{/snippet}
			</PermissionGate>
		{/snippet}
		{#snippet more()}
			<ListMoreMenu
				exportOnly
				onEnterSelectMode={selection.selectionMode ? undefined : () => selection.enterSelectionMode()}
				onExport={() => void exportMatching()}
			/>
		{/snippet}
	</ListPageHeader>

	<StaffCreateModal bind:open={createOpen.open} />

	{#if selection.selectionMode}
		<ListSelectionBar
			selectedCount={selection.selectedIds.length}
			onExport={exportSelected}
			onClear={() => selection.clearSelection()} onExit={() => selection.exitSelectionMode()}
		/>
	{/if}

	<DirectoryColumnData owner={directoryColumns} rows={listVisible} />
	<ListEntityTable onVisibleColumnsChange={(keys) => {
		directoryColumns.keys = keys;
	}} listKey="StaffList"
		{columns}
		rows={listVisible}
		highlightId={selectedId}
		sort={{ column: staffPage.filters.values.sort, dir: staffPage.filters.values.sortDir }}
		onSort={key => cycleSort(key as StaffSortColumn)}
		selectionMode={selection.selectionMode}
		selectedIds={selection.selectedIds}
		onToggleSelected={(id, checked) => selection.toggleSelected(id, checked)}
		onToggleAllVisible={checked => selection.toggleVisible(listVisible, checked)}
		allVisibleSelected={selection.allVisibleSelected(listVisible)}
		loading={listLoading}
		loadingMore={listLoadingMore}
		hasMore={listHasMore}
		total={listTotal}
		visibleCount={listVisibleCount}
		onLoadMore={loadMoreStaff}
		onRowClick={onSelect}
		rowClass={member => !member.isActive && 'opacity-60'}
	>
		{#snippet cell(member, column, ctx)}

			{#if column.key === 'name'}
				<div class={cn('flex items-center gap-3', ctx.selectionMode ? 'col-span-4' : 'col-span-5')}>
					<PersonAvatar
						name={member.name}
						initials={member.initials}
						photoUrl={member.photoUrl}
						size="list"
					/>
					<div class="min-w-0">
						<p class="truncate text-sm font-medium">{member.name}</p>
					</div>
				</div>
			{:else if column.key === 'role'}
				<div class="col-span-3">
					<span
						class="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-foreground/80"
					>
						{formatStaffRoleLabel(member.role, $t)}
					</span>
				</div>
			{:else if column.key === 'classes'}
				<div class="col-span-4">
					{#if member.classes.length > 0}
						<div class="flex flex-wrap gap-1">
							{#each member.classes as classId (classId)}
								<span
									class="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-accent-foreground"
								>
									{classNameFor(classId)}
								</span>
							{/each}
						</div>
					{:else}
						<span class="text-xs text-muted-foreground">—</span>
					{/if}
				</div>
			{:else}{#if directoryColumns.value(member, column.key).includes('; ')}<details><summary class="cursor-pointer truncate text-sm">{directoryColumns.value(member, column.key).split('; ')[0]}…</summary><p class="whitespace-pre-wrap break-words text-sm">{directoryColumns.value(member, column.key)}</p></details>{:else}<span class="whitespace-pre-wrap break-words text-sm">{directoryColumns.value(member, column.key)}</span>{/if}{/if}
		{/snippet}
	</ListEntityTable>
</div>
