<script lang="ts">
	import { t } from '$lib/i18n';
	import { Check } from '$lib/icons';
	import { cn } from '$lib/utils';

	const { guided = false, label, steps, current, onSelect }: {
		guided?: boolean;
		label: string;
		steps: readonly { key: string; label: string; disabled?: boolean; reason?: string }[];
		current: string;
		onSelect: (key: string) => void;
	} = $props();
	const id = $props.id();
</script>

{#if guided}
	{@const index = steps.findIndex(s => s.key === current)}
	<nav class="steps five" aria-label={label}>
		{#each steps as item, i (item.key)}
			{#if i}<span aria-hidden="true" class="track" class:passed={i <= index}></span>{/if}
			<button type="button" class="step" class:past={i < index} class:on={i === index} disabled={item.disabled || i >= index}
				aria-label={`${$t('guided.step', { n: i + 1 })} · ${item.label}`} aria-current={i === index ? 'step' : undefined}
				data-testid={`task-step-${item.key}`} onclick={() => onSelect(item.key)}>
				<span>{#if i < index}<Check size={17} />{:else}{i + 1}{/if}</span><b>{item.label}</b>
			</button>
		{/each}
	</nav>
	<div class="compactStep">{$t('guided.step', { n: index + 1 })} · {steps[index]?.label}</div>
{:else}
	<nav aria-label={label} class="max-h-[25dvh] overflow-auto">
		<ol class="flex flex-wrap gap-2">
			{#each steps as step, index (step.key)}
				<li class="min-w-0">
					<button type="button" disabled={step.disabled} aria-current={current === step.key ? 'step' : undefined}
						aria-describedby={step.disabled && step.reason ? `${id}-${step.key}-reason` : undefined}
						class={cn('ui-nav-target text-left', current === step.key && 'bg-primary/10 text-primary ring-1 ring-inset ring-primary')}
						data-testid={`task-step-${step.key}`} onclick={() => onSelect(step.key)}>
						<span class="shrink-0 whitespace-nowrap tabular-nums" aria-hidden="true">{index + 1}.</span>{step.label}
					</button>
					{#if step.disabled && step.reason}<p id={`${id}-${step.key}-reason`} class="max-w-64 px-4 text-xs text-muted-foreground">{step.reason}</p>{/if}
				</li>
			{/each}
		</ol>
	</nav>
{/if}
