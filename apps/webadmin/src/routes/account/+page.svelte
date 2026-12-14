<script lang="ts">
	import ApiSettings from '$lib/components/ApiSettings.svelte';
	import { administration } from '$lib/composition/context';
	import { design } from '$lib/design';
	import { t } from '$lib/ui.svelte';
	import { createAccountState } from './state.svelte';

	const state = createAccountState(administration());
</script>

<div data-theme="edaya-title"><h1 class={design.title}>{t('My account', 'Mon compte')}</h1></div>
<section data-theme="edaya-surface" class={design.panel}>
	<h2 class={design.title}>{state.admission.me?.email}</h2>
	<p>
		{t(
			'This account is signed in to platform administration.',
			'Ce compte est connecté à l’administration de la plateforme.',
		)}
	</p>
	{#if state.error}<p role="alert" data-theme="edaya-feedback" class={design.error}>{state.error}</p>
		<button class={design.secondary} onclick={state.retry}>
			{t('Retry', 'Réessayer')}
		</button>{:else if state.security}<dl class={design.facts}>
		<dt class={design.recordLabel}>
			{t('Authenticator enabled', 'Application d’authentification activée')}
		</dt>
		<dd class="min-w-0">{state.security.totpEnabled ? t('Yes', 'Oui') : t('No', 'Non')}</dd>
		<dt class={design.recordLabel}>
			{t('Authenticator required', 'Application d’authentification obligatoire')}
		</dt>
		<dd class="min-w-0">{state.security.totpRequired ? t('Yes', 'Oui') : t('No', 'Non')}</dd>
	</dl>{:else}<p role="status" class={design.notice}>
		{t('Loading security status…', 'Chargement de l’état de sécurité…')}
	</p>{/if}
	<ApiSettings />
</section>
