<script lang="ts">
	import { version as release } from '$app/environment';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import * as env from '$env/static/public';
	import { apiBaseUrl } from '$lib/api/api-target';
	import ApiSettings from '$lib/components/ApiSettings.svelte';
	import Overlay from '$lib/components/Overlay.svelte';
	import { installAdministration } from '$lib/composition/provider';
	import { visibleNavigation } from '$lib/config/navigation';
	import { design } from '$lib/design';
	import { createTheme } from '$lib/theme.svelte';
	import { selectLocale, t, ui } from '$lib/ui.svelte';
	import { startNavigation } from '@edaya/web-auth/performance';
	import Activity from 'lucide-svelte/icons/activity';
	import Building2 from 'lucide-svelte/icons/building-2';
	import CircleUserRound from 'lucide-svelte/icons/circle-user-round';
	import History from 'lucide-svelte/icons/history';
	import KeyRound from 'lucide-svelte/icons/key-round';
	import Languages from 'lucide-svelte/icons/languages';
	import LayoutGrid from 'lucide-svelte/icons/layout-grid';
	import LifeBuoy from 'lucide-svelte/icons/life-buoy';
	import LogOut from 'lucide-svelte/icons/log-out';
	import Menu from 'lucide-svelte/icons/menu';
	import Moon from 'lucide-svelte/icons/moon';
	import Palette from 'lucide-svelte/icons/palette';
	import Settings2 from 'lucide-svelte/icons/settings-2';
	import Sun from 'lucide-svelte/icons/sun';
	import UsersRound from 'lucide-svelte/icons/users-round';
	import { MediaQuery } from 'svelte/reactivity';
	import { createShellState } from './shell-state.svelte';
	import '../app.css';

	const { children } = $props();
	if ((env as Record<string, string>).PUBLIC_APP_ENV === 'production' && typeof window !== 'undefined') {
		startNavigation(page.url, apiBaseUrl, release, true);
		beforeNavigate(({ to }) => {
			if (to)
				startNavigation(to.url, apiBaseUrl, release);
		});
	}
	const state = createShellState(installAdministration());
	const theme = createTheme();
	const desktop = new MediaQuery('(min-width: 64rem)');
	const ready = $derived(page.url.pathname !== '/login' && state.admission.status === 'ready');
	const links = $derived(visibleNavigation(state.admission.me));
	const icons = new Map([
		['/', LayoutGrid],
		['/tenants', Building2],
		['/users', UsersRound],
		['/integrations', KeyRound],
		['/settings', Settings2],
		['/support', LifeBuoy],
		['/operations', Activity],
		['/activity', History],
		['/account', CircleUserRound],
	]);
	const groups = $derived([
		{
			label: t('Workspace', 'Espace de travail'),
			paths: ['/', '/tenants', '/users', '/integrations', '/settings'],
		},
		{ label: t('Operations', 'Opérations'), paths: ['/support', '/operations', '/activity'] },
	]);
	afterNavigate(() => (state.menu = false));
	$effect(() => {
		if (desktop.current || !ready)
			state.menu = false;
	});
</script>

{#snippet navigation()}
	<nav data-theme="edaya-rows" aria-label={t('Platform', 'Plateforme')} class="flex flex-col gap-4">
		{#each groups as group (group.label)}
			{@const items = links.filter(link => group.paths.includes(link.href))}
			{#if items.length}
				<ul class="grid w-full gap-1">
					<li class="px-3 py-1"><small>{group.label}</small></li>
					{#each items as item (item.href)}
						{@const Icon = icons.get(item.href)}
						<li>
							<a
								class={[page.url.pathname === item.href ? design.selected : design.quiet, 'w-full justify-start px-3']}
								href={item.href}
								aria-current={page.url.pathname === item.href ? 'page' : undefined}
								onclick={() => (state.menu = false)}
							>
								{#if Icon}<Icon class="shrink-0" size={18} aria-hidden="true" />{/if}{t(item.label, item.french)}
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		{/each}
		<div class="divider my-0"></div>
		<a
			class={[page.url.pathname === '/account' ? design.selected : design.quiet, 'justify-start px-3']}
			href="/account"
			aria-current={page.url.pathname === '/account' ? 'page' : undefined}
			onclick={() => (state.menu = false)}
		>
			<CircleUserRound size={18} aria-hidden="true" />{t('My account', 'Mon compte')}
		</a>
	</nav>
{/snippet}

<svelte:head><title>EDaya Admin</title></svelte:head>
<a class={design.skip} href="#main">
	{t('Skip to content', 'Aller au contenu')}
</a>
<div data-theme="edaya-surface">
	<header class={[design.frame, 'navbar flex-wrap justify-between gap-2 py-3']}>
		<div class="flex items-center gap-2">
			{#if ready}<button
				class={[design.rowIcon, 'lg:hidden']}
				aria-label="Navigation"
				aria-haspopup="dialog"
				aria-expanded={state.menu}
				onclick={() => (state.menu = true)}
			>
				<Menu aria-hidden="true" />
			</button>{/if}
			<a href="/" class="flex items-center gap-3">
				<img
					src={theme.dark ? '/brand/edaya-horizontal-blanc.svg' : '/brand/edaya-horizontal-couleur.svg'}
					alt="EDaya"
					class="w-(--edaya-logo)" width="128"
					height="36"
				/>
				<span class={design.brandBadge}>Admin</span>
			</a>
		</div>
		<div class="order-last flex w-full flex-wrap items-center gap-2 md:order-none md:ml-auto md:w-auto">
			<label data-theme="edaya-field" class={[design.select, 'w-auto']}>
				<Languages class="hidden shrink-0 sm:block" size={16} aria-hidden="true" />
				<select
					aria-label={t('Language', 'Langue')}
					value={ui.locale}
					onchange={event => selectLocale(event.currentTarget.value)}
				>
					<option value="fr">Français</option>
					<option value="en">English</option>
				</select>
			</label>
			<label data-theme="edaya-field" class={[design.select, 'w-auto']}>
				<Palette class="hidden shrink-0 sm:block" size={16} aria-hidden="true" />
				<select
					aria-label={t('Theme', 'Thème')}
					value={theme.palette}
					onchange={event => theme.selectPalette(event.currentTarget.value)}
				>
					<option value="edaya">EDaya</option>
					<option value="default">{t('Default', 'Par défaut')}</option>
				</select>
			</label>
			<label data-theme="edaya-field" class={[design.select, 'w-auto']}>
				{#if theme.dark}<Moon class="hidden shrink-0 sm:block" size={16} aria-hidden="true" />{:else}<Sun class="hidden shrink-0 sm:block" size={16} aria-hidden="true" />{/if}
				<select
					aria-label={t('Color mode', 'Mode de couleur')}
					value={theme.choice}
					onchange={event => theme.select(event.currentTarget.value)}
				>
					<option value="system">{t('System', 'Système')}</option>
					<option value="light">{t('Light', 'Clair')}</option>
					<option value="dark">{t('Dark', 'Sombre')}</option>
				</select>
			</label>
		</div>
		{#if state.admission.status === 'ready' || state.admission.status === 'restricted'}
			<button
				class={design.quiet}
				aria-label={t('Sign out', 'Se déconnecter')}
				onclick={state.signOut}
			>
				<LogOut size={16} aria-hidden="true" />
				<span class="hidden sm:inline">{t('Sign out', 'Se déconnecter')}</span>
			</button>
		{/if}
	</header>
</div>
<div class={design.frame}>
	{#if state.logoutError}<p role="alert" data-theme="edaya-feedback" class={design.error}>
		{state.logoutError}
		<button class={design.secondary} onclick={state.signOut}>{t('Retry', 'Réessayer')}</button>
	</p>{/if}
	<div class="flex items-start gap-6 py-4 md:py-6">
		{#if ready}
			<aside data-theme="edaya-surface" class={[design.card, 'p-3 sticky top-4 hidden max-h-[90dvh] w-64 shrink-0 overflow-y-auto lg:block']}>
				{@render navigation()}
			</aside>
			{#if state.menu}<Overlay title="Navigation" placement="start" onclose={() => (state.menu = false)}>
				{@render navigation()}
			</Overlay>{/if}
		{/if}
		<main
			id="main"
			tabindex="-1"
			class={[design.workspace, 'flex-1', !ready && 'mx-auto max-w-md sm:mt-12']}
		>
			{#if page.url.pathname === '/login' || ready}
				{@render children()}
			{:else if state.admission.status === 'restricted'}
				<div data-theme="edaya-title"><h1 class={design.title}>{t('Platform access required', 'Accès plateforme requis')}</h1></div>
				<p class={design.warning}>
					{t(
						'This account does not have active platform access. Contact your administrator.',
						'Ce compte ne dispose pas d’un accès actif à la plateforme. Contactez votre administrateur.',
					)}
				</p>
				<button class={design.primary} onclick={() => state.refreshAdmission()}>
					{t('Check again', 'Vérifier à nouveau')}
				</button>
				<ApiSettings />
			{:else if state.admission.status === 'error'}
				<div data-theme="edaya-title"><h1 class={design.title}>
					{t('Unable to verify access', 'Impossible de vérifier l’accès')}
				</h1></div>
				<button class={design.primary} onclick={() => state.refreshAdmission()}>
					{t('Retry', 'Réessayer')}
				</button>
				<ApiSettings />
			{:else}
				<p role="status" class={design.notice}>
					<span class={design.spinner}></span>
					{t('Checking access…', 'Vérification de l’accès…')}
				</p>
			{/if}
		</main>
	</div>
</div>
