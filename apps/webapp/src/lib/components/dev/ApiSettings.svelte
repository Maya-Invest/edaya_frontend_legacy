<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '$lib/components/ui/button/button.svelte';
	import Label from '$lib/components/ui/label/label.svelte';
	import SelectField from '$lib/components/ui/SelectField.svelte';
	import { apiTargets } from '$lib/env/api-target';
	import { t } from '$lib/i18n';
	import { ChevronDown, Settings2 } from '$lib/icons';
	import { getDirtyWork } from '$lib/interaction/dirty-work.svelte';

	const uid = $props.id();
	const dirtyWork = getDirtyWork();
	let expanded = $state(false);
	let selected = $state(apiTargets.active.id);
	let failed = $state(false);
	const target = $derived(apiTargets.options.find(option => option.id === selected));

	function apply() {
		if (!target || selected === apiTargets.active.id)
			return;
		const id = selected;
		function change() {
			if (!apiTargets.save(id)) {
				failed = true;
				return;
			}
			// Recreate the transports and discard the current page's tokens and challenges.
			window.location.replace(resolve('/login'));
		}
		if (dirtyWork)
			dirtyWork.request(change);
		else
			change();
	}
</script>

{#if apiTargets.enabled}
	<div class="mx-auto mt-3 w-full max-w-[420px]">
		<Button variant="ghost" size="sm" aria-expanded={expanded} aria-controls={`${uid}-panel`} onclick={() => expanded = !expanded}>
			<Settings2 class="size-4" />
			{$t('apiSettings.title')} · {$t(`apiSettings.${apiTargets.active.id}`)}
			<ChevronDown class={expanded ? 'size-4 rotate-180' : 'size-4'} />
		</Button>
		<div id={`${uid}-panel`} hidden={!expanded}>
			<div class="mt-2 grid gap-3 rounded-collection border border-border bg-card p-4 text-left">
				<Label for={uid}>{$t('apiSettings.server')}</Label>
				<SelectField id={uid} bind:value={selected} aria-describedby={`${uid}-url`}>
					{#each apiTargets.options as option (option.id)}
						<option value={option.id}>{$t(`apiSettings.${option.id}`)}{option.id === apiTargets.fallback.id ? ` (${$t('apiSettings.default')})` : ''}</option>
					{/each}
				</SelectField>
				<p id={`${uid}-url`} class="break-all text-sm text-muted-foreground">{target?.url}</p>
				<p class="text-sm text-muted-foreground">{$t('apiSettings.hint')}</p>
				{#if failed}<p role="alert" class="text-sm text-destructive">{$t('apiSettings.error')}</p>{/if}
				<Button disabled={selected === apiTargets.active.id} onclick={apply}>{$t('apiSettings.apply')}</Button>
			</div>
		</div>
	</div>
{/if}
