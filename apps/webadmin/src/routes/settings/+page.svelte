<script lang="ts">
	import { can } from '$lib/auth/platform-session';
	import ListStatus from '$lib/components/ListStatus.svelte';
	import MutationDialog from '$lib/components/MutationDialog.svelte';
	import { administration } from '$lib/composition/context';
	import { design } from '$lib/design';
	import { t, ui } from '$lib/ui.svelte';
	import { settingsTabs } from './sections';
	import { createSettingsState } from './state.svelte';

	const state = createSettingsState(administration());
</script>

<div data-theme="edaya-title"><h1 class={design.title}>{t('Settings', 'Paramètres')}</h1></div>
<p>
	{t(
		'Manage platform operations and the defaults and limits that apply to schools.',
		'Gérez les opérations de la plateforme ainsi que les valeurs par défaut et les limites applicables aux écoles.',
	)}
</p>
<nav data-theme="edaya-rows" class="flex gap-2 w-fit max-w-full flex-wrap" aria-label={t('Settings views', 'Vues des paramètres')}>
	{#each settingsTabs as tab (tab.id)}<a
		class={[state.tab === tab.id ? design.selected : design.tab, 'whitespace-normal']}
		href={tab.id === 'platform' ? '/settings' : '/settings?tab=schools'}
		aria-current={state.tab === tab.id ? 'page' : undefined}
	>
		{t(...tab.title)}
	</a>{/each}
</nav>
<ListStatus
	allowed={can(state.admission.me, 'PLATFORM_SETTINGS_READ')}
	loading={state.loading}
	error={state.error}
	empty={false}
	retry={state.refresh}
/>
{#if state.snapshot}
	{#if state.saved}<p data-theme="edaya-feedback" class={design.success} role="status">
		{t('Settings saved.', 'Paramètres enregistrés.')}
	</p>{/if}
	{#if state.tab === 'schools'}
		<aside
			data-theme="edaya-feedback" class={[design.info, 'flex flex-col items-start gap-1']}
			aria-label={t('School policy scope', 'Portée des règles des écoles')}
		>
			<p>
				{t(
					'Limits apply to every school. Defaults apply to all schools that inherit them, including existing schools.',
					'Les limites s’appliquent à toutes les écoles. Les valeurs par défaut s’appliquent aux écoles qui en héritent, y compris les écoles existantes.',
				)}
			</p>
			<p>
				{t(
					'School-specific preferences are managed in the school app: School administration → Preferences. Schools can inherit, enable when allowed, or disable automatic invitations and teacher codes.',
					'Les préférences propres à une école se gèrent dans l’application école : Administration de l’école → Préférences. Les écoles peuvent hériter, activer lorsque permis ou désactiver les invitations automatiques et les codes enseignant.',
				)}
			</p>
		</aside>
	{/if}
	<div class="grid gap-4 xl:grid-cols-2">
		{#each state.sections as section (section.id)}
			<section data-theme="edaya-surface" class={design.panel} aria-labelledby={`settings-${section.id}`}>
				<header class="flex flex-wrap items-center justify-between gap-3">
					<h2 class={design.title} id={`settings-${section.id}`}>{t(...section.title)}</h2>
					{#if can(state.admission.me, 'PLATFORM_SETTINGS_MANAGE')}<button
						class={design.secondary}
						aria-label={t('Edit ', 'Modifier : ') + t(...section.title)}
						onclick={() => state.edit(section)}
					>
						{t('Edit', 'Modifier')}
					</button>{/if}
				</header>
				<p>{t(...section.description)}</p>
				<dl class="grid gap-3">
					{#each section.fields as field (field.key)}
						<div data-theme="edaya-surface" class={[design.card, 'gap-1 p-3']}>
							<dt class={design.recordLabel}>{t(...field.label)}</dt>
							<dd class="min-w-0">
								<strong>
									{field.kind === 'toggle'
										? state.snapshot[field.key]
											? t('Enabled', 'Activé')
											: t('Disabled', 'Désactivé')
										: state.snapshot[field.key].toLocaleString(ui.locale)}
								</strong>
								{#if field.key === 'profilePhotoMaxBytes'}<span>
									· {(state.snapshot.profilePhotoMaxBytes / 1048576).toLocaleString(ui.locale, {
										maximumFractionDigits: 3,
									})}
									{t('MiB', 'Mio')}
								</span>{/if}
								<small class="block">{t(...field.description)}</small>
							</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/each}
		<section
			class={[design.warning, 'col-span-full flex flex-col items-start gap-2']}
			aria-labelledby="settings-spark"
		>
			<h2 class={design.title} id="settings-spark">Spark — {t('Blocked', 'Bloqué')}</h2>
			<p>
				{t(
					'Spark settings cannot be changed until the Spark application enforces these policies and has been verified.',
					'Les paramètres Spark ne peuvent pas être modifiés tant que l’application Spark n’applique pas ces règles et n’a pas été vérifiée.',
				)}
			</p>
		</section>
	</div>
{/if}
{#if state.editing && state.draft}
	<MutationDialog
		title={t('Edit ', 'Modifier : ') + t(...state.editing.title)}
		saving={state.mutation.saving}
		error={state.saveError}
		onclose={state.close}
	>
		<p>{t(...state.editing.description)}</p>
		<form
			class="grid gap-4 min-w-0"
			onsubmit={(event) => {
				event.preventDefault();
				void state.save();
			}}
		>
			<fieldset class="grid min-w-0 gap-4" disabled={state.mutation.saving}>
				<legend class="sr-only">{t(...state.editing.title)}</legend>
				{#each state.editing.fields as field (field.key)}
					<div>
						{#if field.kind === 'toggle'}
							<label class={design.check}>
								<input
									class={design.checkbox}
									type="checkbox"
									aria-describedby={`hint-${field.key}`}
									bind:checked={state.draft[field.key]}
								/>
								{t(...field.label)}
							</label>
						{:else}
							<label class="flex min-w-0 flex-col gap-1">
								{t(...field.label)}
								<input
									data-theme="edaya-field" class={[design.input, 'w-full']}
									type="number"
									min={field.min}
									max={field.max}
									step="1"
									required
									aria-describedby={`hint-${field.key}`}
									bind:value={state.draft[field.key]}
								/>
							</label>
						{/if}
						<small class="block" id={`hint-${field.key}`}>{t(...field.description)}</small>
					</div>
				{/each}
				<label class="flex min-w-0 flex-col gap-1">
					{t('Reason for the change', 'Motif du changement')}
					<textarea
						data-theme="edaya-field" class={design.textarea}
						required
						minlength="3"
						maxlength="1000"
						bind:value={state.reason}></textarea>
				</label>
			</fieldset>
			<button class={design.primary} disabled={state.mutation.saving}>
				{state.mutation.saving
					? t('Saving…', 'Enregistrement…')
					: t('Save changes', 'Enregistrer les modifications')}
			</button>
		</form>
	</MutationDialog>
{/if}
