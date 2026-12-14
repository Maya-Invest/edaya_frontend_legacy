<script lang="ts">
	import type { School } from '$lib/state/school-lookup.svelte';
	import { administration } from '$lib/composition/context';
	import { design } from '$lib/design';
	import { createSchoolLookup } from '$lib/state/school-lookup.svelte';
	import { t } from '$lib/ui.svelte';
	import { Combobox } from 'bits-ui';

	let { value = $bindable(''), required = false }: { value?: string; required?: boolean } = $props();
	const uid = $props.id();
	let input = $state<HTMLInputElement | null>(null);
	const lookup = createSchoolLookup(administration(), () => value);
	function info(row: School) {
		return [row.shortName, row.city, row.country, row.id].filter(Boolean).join(' · ');
	}
	$effect(() => {
		input?.setCustomValidity(
			(lookup.query || value) && (!value || lookup.picked?.id !== value)
				? t('Choose a school from the results.', 'Choisissez une école dans les résultats.')
				: '',
		);
	});
	function edit(text: string) {
		value = '';
		lookup.picked = undefined;
		lookup.query = text;
		lookup.offset = 0;
		lookup.open = true;
	}
	function choose(row: School) {
		input?.focus();
		lookup.picked = row;
		value = row.id;
		lookup.query = '';
		lookup.offset = 0;
		lookup.open = false;
		lookup.error = '';
	}
</script>

<div class="flex min-w-0 flex-auto w-full flex-col gap-1">
	<label for={uid}>{t('School', 'École')}</label>
	<input type="hidden" name="schoolId" {value} />
	<Combobox.Root
		type="single"
		{value}
		bind:open={lookup.open}
		allowDeselect={false}
		inputValue={value ? (lookup.picked?.name ?? value) : lookup.query}
		onValueChange={(id) => {
			const row = lookup.items.find(item => item.id === id);
			if (row)
				choose(row);
		}}
	>
		<div class="flex gap-1">
			<Combobox.Input
				data-theme="edaya-field" class={[design.input, 'w-full']}
				id={uid}
				bind:ref={input}
				aria-controls={lookup.open ? `${uid}-list` : undefined}
				autocomplete="off"
				{required}
				placeholder={t('Search schools…', 'Rechercher une école…')}
				oninput={event => edit(event.currentTarget.value)}
				onfocus={() => {
					if (value)
						input?.select();
				}}
				onclick={() => (lookup.open = true)}
			/>
			{#if value || lookup.query}
				<button
					class={design.icon}
					type="button"
					aria-label={t('Clear school', 'Effacer l’école')}
					onclick={() => {
						edit('');
						input?.focus();
					}}
				>
					×
				</button>
			{/if}
		</div>
		{#if value && lookup.picked}<small>{info(lookup.picked)}</small>{/if}
		{#if lookup.error}
			<p role="alert" data-theme="edaya-feedback" class={design.error}>{lookup.error}</p>
			<button
				type="button"
				class={design.secondary}
				onclick={() => {
					lookup.error = '';
					lookup.retry++;
					input?.focus();
					lookup.open = true;
				}}
			>
				{t('Retry', 'Réessayer')}
			</button>
		{:else if lookup.open && lookup.loading}<small role="status">{t('Searching…', 'Recherche…')}</small>
		{:else if lookup.open && !lookup.items.length}<small role="status">
			{t('No schools found', 'Aucune école trouvée')}
		</small>{/if}
		<Combobox.ContentStatic
			data-theme="edaya-rows"
			id={`${uid}-list`}
			aria-label={t('Schools', 'Écoles')}
			class="max-h-56 overflow-y-auto"
		>
			{#each lookup.items as row (row.id)}
				<Combobox.Item value={row.id} label={row.name}>
					{#snippet children({ highlighted })}
						<span
							class={[
								highlighted ? design.selected : design.quiet,
								'w-full flex-col items-start gap-0 wrap-anywhere',
							]}
						>
							{row.name}
							<small>{info(row)}</small>
						</span>
					{/snippet}
				</Combobox.Item>
			{/each}
		</Combobox.ContentStatic>
		{#if !value && lookup.total > lookup.limit && !lookup.loading && !lookup.error}
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					class={design.secondary}
					disabled={!lookup.offset}
					onclick={() => {
						input?.focus();
						lookup.offset -= lookup.limit;
						lookup.open = true;
					}}
				>
					{t('Previous', 'Précédent')}
				</button>
				<button
					type="button"
					class={design.secondary}
					disabled={lookup.offset + lookup.limit >= lookup.total}
					onclick={() => {
						input?.focus();
						lookup.offset += lookup.limit;
						lookup.open = true;
					}}
				>
					{t('Next', 'Suivant')}
				</button>
			</div>
		{/if}
	</Combobox.Root>
</div>
