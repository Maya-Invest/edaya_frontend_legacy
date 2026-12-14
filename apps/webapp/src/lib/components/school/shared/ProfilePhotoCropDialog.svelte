<script lang="ts">
	import Button from '$lib/components/ui/button/button.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { composeProfilePhotoPolicy } from '$lib/composition/profile-photo-policy';
	import { t } from '$lib/i18n';
	import { createProfilePhotoPolicy } from './profile-photo-policy.svelte';
	import ProfilePhotoCropPreview from './ProfilePhotoCropPreview.svelte';

	let {
		open = $bindable(false),
		source = null,
		onConfirm,
	}: {
		open?: boolean;
		source: Blob | null;
		onConfirm: (file: File) => Promise<boolean | void> | boolean | void;
	} = $props();

	let busy = $state(false);
	const policy = createProfilePhotoPolicy(composeProfilePhotoPolicy(), () => open);

	function handleOpenChange(next: boolean) {
		if (busy && !next) {
			return;
		}
		open = next;
	}

	async function confirm(file: File) {
		const saved = await onConfirm(file);
		if (saved !== false)
			open = false;
	}
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
	<Dialog.Content data-testid="profile-photo-crop-dialog">
		<Dialog.Header>
			<Dialog.Title>{$t('profilePhoto.cropTitle')}</Dialog.Title>
			<Dialog.Description>{$t('profilePhoto.cropHint')}</Dialog.Description>
		</Dialog.Header>
		{#if policy.loading}<p role="status">{$t('dataState.loading')}</p>
		{:else if policy.failed}<p role="alert">{$t('dataState.error')}</p><Button variant="outline" onclick={policy.retry}>{$t('common.retry')}</Button>
		{:else if source && policy.maxBytes}
			{#key source}
				<ProfilePhotoCropPreview
					{source}
					maxBytes={policy.maxBytes}
					bind:busy
					onConfirm={confirm}
					onCancel={() => handleOpenChange(false)}
				/>
			{/key}
		{:else}
			<Dialog.Footer>
				<Button type="button" variant="ghost" onclick={() => handleOpenChange(false)}>
					{$t('common.cancel')}
				</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
