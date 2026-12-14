<script lang="ts">
	import type { PrimaryStatus } from '$lib/auth/client';
	import Button from '$lib/components/ui/button/button.svelte';
	import { testOtpAccess } from '$lib/composition/test-otp';
	import { t } from '$lib/i18n';
	import { onMount } from 'svelte';
	import { TestOtpPanelState } from './test-otp-panel-state.svelte';

	const {
		primary,
		busy,
		now,
		onCode,
		onClear,
	}: {
		primary: PrimaryStatus | null;
		busy: boolean;
		now: number;
		onCode?: (code: string) => void;
		onClear?: (code: string) => void;
	} = $props();
	const state = new TestOtpPanelState(
		testOtpAccess,
		() => primary,
		() => busy,
		() => now,
		code => onCode?.(code),
		code => onClear?.(code),
	);
	$effect(() => state.synchronize());
	onMount(() => state.mount());
</script>

{#if state.available && state.pending && state.visible}
	<div class="space-y-2 rounded-collection border border-dashed p-3" data-testid="auth-testing-panel">
		<p class="text-xs text-muted-foreground">{$t('auth.testingOnly')}</p>
		<Button type="button" variant="outline" data-testid="auth-test-reveal" disabled={busy || state.loading} onclick={() => void state.enter()}>{$t('auth.enterTestCode')}</Button>
		{#if state.entered}<p role="status" data-testid="auth-test-entered" class="text-xs text-muted-foreground">{$t('auth.testCodeEntered')}</p>{/if}
		{#if state.failed}<p role="status">{$t('auth.testCodeUnavailable')}</p>{/if}
	</div>
{/if}
