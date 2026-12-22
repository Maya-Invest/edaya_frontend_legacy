<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { t } from '$lib/i18n';
	import { X } from '$lib/icons';

	let { open = $bindable(false), title, children }: { open: boolean; title: string; children: Snippet } = $props();
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-w-[min(490px,94vw)] p-0">
		<div class="guided-import popup" data-testid="import-dialog">
			<div class="between">
				<Dialog.Title>{title}</Dialog.Title>
				<button type="button" class="iconBtn" aria-label={$t('common.close')} onclick={() => open = false}><X size={17} /></button>
			</div>
			{@render children()}
		</div>
	</Dialog.Content>
</Dialog.Root>
