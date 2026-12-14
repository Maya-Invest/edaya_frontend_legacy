<script lang="ts">
	import type { createSchoolsState } from '../tenants/state.svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { can } from '$lib/auth/platform-session';
	import DetailDialog from '$lib/components/DetailDialog.svelte';
	import ListStatus from '$lib/components/ListStatus.svelte';
	import MutationDialog from '$lib/components/MutationDialog.svelte';
	import { administration } from '$lib/composition/context';

	import { design } from '$lib/design';
	import { t } from '$lib/ui.svelte';
	import Building2 from 'lucide-svelte/icons/building-2';
	import ChevronDown from 'lucide-svelte/icons/chevron-down';
	import Folder from 'lucide-svelte/icons/folder';
	import Info from 'lucide-svelte/icons/info';
	import Layers from 'lucide-svelte/icons/layers';
	import Plus from 'lucide-svelte/icons/plus';
	import Search from 'lucide-svelte/icons/search';
	import { SvelteURL } from 'svelte/reactivity';
	import OrganizationPager from './OrganizationPager.svelte';
	import { createOrganizationsState } from './state.svelte';

	const { directory }: { directory: ReturnType<typeof createSchoolsState> } = $props();
	const editor = createOrganizationsState(administration(), () => directory.refreshOrganizations());
	const query = $derived(directory.organizationQuery);
	let expanded = $state(false);
	const current = $derived(page.url.searchParams.get('organization'));
	const split = $derived(directory.schools.allowed);
	let selectedId = $state<string>();
	const selected = $derived(directory.organizations.find(o => o.id === selectedId));
	const visible = $derived(directory.organizationPage);
	const manage = $derived(can(directory.schools.admission.me, 'PLATFORM_ORGANIZATION_MANAGE'));
	function choose(event: MouseEvent) {
		expanded = false;
		if ((event.currentTarget as HTMLAnchorElement).href === page.url.href)
			event.preventDefault();
	}
	function link(id: string | null) {
		const url = new SvelteURL(page.url);
		url.searchParams.delete('offset');
		url.searchParams.delete('detail');
		if (id === null)
			url.searchParams.delete('organization');
		else url.searchParams.set('organization', id);
		return resolve('/tenants') + url.search;
	}
</script>

<aside data-theme="edaya-surface" class={[design.card, 'self-start w-full min-w-0 p-3 gap-3', split && 'xl:w-60 xl:shrink-0']}>
	{#if split}
		<button
			class={[design.secondary, 'xl:hidden']}
			aria-expanded={expanded}
			aria-controls="organization-options"
			onclick={() => (expanded = !expanded)}
		>
			<Building2 size={18} aria-hidden="true" />
			{t('Organizations', 'Organisations')}
			<span><ChevronDown size={17} aria-hidden="true" /></span>
		</button>
	{/if}
	<div data-theme="edaya-rows" id="organization-options" class={['flex-col gap-2', split && !expanded ? 'hidden xl:flex' : 'flex']}>
		<header class="flex flex-wrap items-center justify-between gap-3">
			<h2 class={design.title}>{t('Organizations', 'Organisations')}</h2>
			{#if manage}
				<button
					class={design.add}
					aria-label={t('Add organization', 'Ajouter une organisation')}
					title={t('Add organization', 'Ajouter une organisation')}
					onclick={() => editor.edit()}
				>
					<Plus size={19} aria-hidden="true" />
				</button>
			{/if}
		</header>
		<label data-theme="edaya-field" class={[design.input, 'w-full']}>
			<Search size={16} aria-hidden="true" />
			<input
				class="min-w-0"
				type="search"
				bind:value={directory.organizationQuery}
				maxlength={120}
				aria-label={t('Find organization', 'Rechercher une organisation')}
				placeholder={t('Find organization', 'Rechercher…')}
			/>
		</label>
		{#if split}
			<a
				class={[current === null ? design.selected : design.quiet, 'flex-1 justify-start']}
				href={link(null)}
				aria-current={current === null ? 'page' : undefined}
				onclick={choose}
			>
				<Layers size={17} aria-hidden="true" />{t('All schools', 'Toutes les écoles')}
			</a>
			<a
				class={[current === '' ? design.selected : design.quiet, 'flex-1 justify-start']}
				href={link('')}
				aria-current={current === '' ? 'page' : undefined}
				onclick={choose}
			>
				<Folder size={17} aria-hidden="true" />{t('Unassigned', 'Sans organisation')}
			</a>
		{/if}
		<ListStatus
			allowed
			loading={directory.organizationsLoading}
			error={directory.organizationsError}
			empty={!visible.length && !!query}
			retry={directory.refreshOrganizations}
		/>
		{#if visible.length}
			<div class="flex flex-col gap-1 max-h-[60dvh] overflow-y-auto">
				{#each visible as row (row.id)}
					<div class="flex items-center gap-1">
						{#snippet name()}
							<Building2 size={17} aria-hidden="true" />
							<span>
								{row.name}{#if row.archived}<small class="block">{t('Archived', 'Archivée')}</small>{/if}
							</span>
						{/snippet}
						{#if split}
							<a
								class={[current === row.id ? design.selected : design.quiet, 'flex-1 justify-start']}
								href={link(row.id)}
								aria-current={current === row.id ? 'page' : undefined}
								onclick={choose}
							>
								{@render name()}
							</a>
							<button
								class={design.rowIcon}
								title={t('Organization details', 'Fiche de l’organisation')}
								aria-label={`${t('Organization details', 'Fiche de l’organisation')} · ${row.name}`}
								onclick={() => (selectedId = row.id)}
							>
								<Info size={17} aria-hidden="true" />
							</button>
						{:else}
							<button
								class={[design.quiet, 'flex-1 justify-start']}
								onclick={() => (selectedId = row.id)}
							>
								{@render name()}
							</button>
						{/if}
					</div>
				{/each}
			</div>
		{:else if !query && !directory.organizationsLoading && !directory.organizationsError}
			<small class="block">{t('No organizations yet', 'Aucune organisation pour le moment')}</small>
		{/if}
		<OrganizationPager {directory} />
	</div>
</aside>

{#if selected}<DetailDialog title={selected.name} onclose={() => (selectedId = undefined)}>
	<dl class={design.facts}>
		<dt class={design.recordLabel}>{t('Email', 'Courriel')}</dt>
		<dd class="min-w-0">{selected.email ?? '—'}</dd>
		<dt class={design.recordLabel}>{t('Phone', 'Téléphone')}</dt>
		<dd class="min-w-0">{selected.phone ?? '—'}</dd>
		<dt class={design.recordLabel}>{t('Address', 'Adresse')}</dt>
		<dd class="min-w-0">{selected.address ?? '—'}</dd>
	</dl>
	{#if manage}<button
		class={design.primary}
		onclick={() => {
			editor.edit(selected);
			selectedId = undefined;
		}}
	>
		{t('Edit organization', 'Modifier l’organisation')}
	</button>{/if}
</DetailDialog>{/if}
{#if editor.editing}<MutationDialog
	title={t('Organization details', 'Coordonnées de l’organisation')}
	saving={editor.mutation.saving}
	error={editor.mutation.error}
	onclose={editor.close}
>
	<form data-theme="edaya-filters"
		class="grid gap-4 min-w-0"
		onsubmit={(event) => {
			event.preventDefault();
			void editor.save();
		}}
	>
		<label data-theme="edaya-field" class={[design.input, 'w-full']}>
			{t('Name', 'Nom')}
			<input data-theme="edaya-field" class={[design.input, 'w-full']} required maxlength="200" bind:value={editor.draft.name} />
		</label>
		<label data-theme="edaya-field" class={[design.input, 'w-full']}>
			{t('Email', 'Courriel')}
			<input data-theme="edaya-field" class={[design.input, 'w-full']} type="email" maxlength="254" bind:value={editor.draft.email} />
		</label>
		<label data-theme="edaya-field" class={[design.input, 'w-full']}>
			{t('Phone', 'Téléphone')}
			<input data-theme="edaya-field" class={[design.input, 'w-full']} type="tel" maxlength="50" bind:value={editor.draft.phone} />
		</label>
		<label data-theme="edaya-field" class={[design.input, 'w-full']}>
			{t('Address', 'Adresse')}
			<textarea
				data-theme="edaya-field" class={design.textarea}
				maxlength="1000"
				bind:value={editor.draft.address}></textarea>
		</label>
		<label class={design.check}>
			<input
				class={design.checkbox}
				type="checkbox"
				bind:checked={editor.draft.archived}
			/>
			{t('Archive this organization', 'Archiver cette organisation')}
		</label>
		<small class="block">
			{t(
				'Only organizations without schools can be archived.',
				'Seules les organisations sans école peuvent être archivées.',
			)}
		</small>
		<button class={design.primary} disabled={editor.mutation.saving}>
			{t('Save', 'Enregistrer')}
		</button>
	</form>
</MutationDialog>{/if}
