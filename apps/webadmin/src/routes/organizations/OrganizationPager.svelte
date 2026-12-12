<script lang="ts">
	import type { createSchoolsState } from '../tenants/state.svelte';
	import { design } from '$lib/design';
	import { t } from '$lib/ui.svelte';

	const { directory }: { directory: ReturnType<typeof createSchoolsState> } = $props();
</script>

{#if directory.organizationOffset || directory.organizationNext}
	<div class="flex flex-wrap gap-1">
		<button type="button" class={design.quiet} disabled={!directory.organizationOffset || directory.organizationsLoading}
			onclick={() => directory.moveOrganizations(-1)}>{t('Previous', 'Précédent')}</button>
		<button type="button" class={design.quiet} disabled={!directory.organizationNext || directory.organizationsLoading}
			onclick={() => directory.moveOrganizations(1)}>{t('Next', 'Suivant')}</button>
	</div>
{/if}
