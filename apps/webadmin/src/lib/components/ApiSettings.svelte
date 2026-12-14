<script lang="ts">
	import { resolve } from '$app/paths';
	import { apiTargets } from '$lib/api/api-target';
	import { design } from '$lib/design';
	import { t } from '$lib/ui.svelte';
	import Settings2 from 'lucide-svelte/icons/settings-2';

	const { disabled = false }: { disabled?: boolean } = $props();
	const uid = $props.id();
	let expanded = $state(false);
	let selected = $state(apiTargets.active.id);
	let failed = $state(false);
	const target = $derived(apiTargets.options.find(option => option.id === selected));
	const labels = $derived({
		configured: t('Configured API', 'API configurée'),
		staging: t('Staging', 'Préproduction'),
		rust: t('Staging (Rust)', 'Préproduction (Rust)'),
		local: 'Local',
	});

	function apply() {
		if (disabled || !target || selected === apiTargets.active.id)
			return;
		if (!apiTargets.save(selected)) {
			failed = true;
			return;
		}
		// Recreate both transports without retaining tokens or a pending challenge.
		window.location.replace(resolve('/login'));
	}
</script>

{#if apiTargets.enabled}
	<div class="grid min-w-0 max-w-md gap-3">
		<button
			type="button"
			class={[design.quiet, 'justify-self-start']}
			aria-expanded={expanded}
			aria-controls={uid}
			onclick={() => (expanded = !expanded)}
		>
			<Settings2 size={16} aria-hidden="true" />
			{t('API settings', 'Paramètres API')} · {labels[apiTargets.active.id]}
		</button>
		<div id={uid} hidden={!expanded}>
			<div class="grid min-w-0 gap-3">
				<label class="flex min-w-0 flex-col gap-1">
					{t('API server', 'Serveur API')}
					<select
						data-theme="edaya-field"
						class={[design.select, 'w-full']}
						bind:value={selected}
						aria-describedby={`${uid}-url`}
						onchange={() => (failed = false)}
						{disabled}
					>
						{#each apiTargets.options as option (option.id)}
							<option value={option.id}>
								{labels[option.id]}{option.id === apiTargets.fallback.id ? ` (${t('default', 'par défaut')})` : ''}
							</option>
						{/each}
					</select>
				</label>
				<code id={`${uid}-url`} aria-live="polite">{target?.url || window.location.origin}</code>
				<p>
					{t(
						'Switching reopens sign-in and clears any code in progress. This browser will remember your choice.',
						'Changer de serveur rouvre la page de connexion et efface tout code en cours. Ce navigateur mémorisera votre choix.',
					)}
				</p>
				{#if failed}
					<p role="alert" data-theme="edaya-feedback" class={design.error}>
						{t(
							'Could not save your choice. Allow site storage and try again.',
							'Impossible d’enregistrer votre choix. Autorisez le stockage du site et réessayez.',
						)}
					</p>
				{/if}
				<button type="button" class={design.secondary} disabled={disabled || selected === apiTargets.active.id} onclick={apply}>
					{t('Switch API', 'Changer d’API')}
				</button>
			</div>
		</div>
	</div>
{/if}
