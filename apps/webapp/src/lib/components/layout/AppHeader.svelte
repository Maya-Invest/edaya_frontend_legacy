<script lang="ts">
	import type { AccountActor } from '$lib/auth/account-actor';
	import { resolve } from '$app/paths';
	import { academicContext } from '$lib/academic/context.svelte';
	import LanguageSelector from '$lib/components/layout/LanguageSelector.svelte';
	import PersonAvatar from '$lib/components/school/shared/PersonAvatar.svelte';
	import Button from '$lib/components/ui/button/button.svelte';
	import { t } from '$lib/i18n';
	import { Bell, ChevronDown, Crown, HeartHandshake, LogOut, PanelLeft, PanelLeftClose, Shield, User } from '$lib/icons';
	import { getDirtyWork } from '$lib/interaction/dirty-work.svelte';
	import { cn } from '$lib/utils';

	type ProfileSection = 'profile' | 'notifications' | 'security';

	let {
		height = $bindable(),
		actor,
		schoolId,
		canTransfer,
		navigationOpen,
		profileOpen,
		onToggleNavigation,
		onOpenProfile,
		onLogout,
	}: {
		height?: number;
		actor: AccountActor;
		schoolId: string | null;
		canTransfer: boolean;
		navigationOpen: boolean;
		profileOpen: boolean;
		onToggleNavigation: () => void;
		onOpenProfile: (section?: ProfileSection) => void;
		onLogout?: () => void | Promise<void>;
	} = $props();

	const uid = $props.id();
	const dirtyWork = getDirtyWork();
	let menuOpen = $state(false);
	let ref = $state<HTMLDivElement | null>(null);
	let popup = $state<HTMLDivElement | null>(null);
	let popupOffset = $state(0);

	$effect(() => {
		if (!menuOpen)
			return;
		const onClick = (e: MouseEvent) => {
			if (ref && !ref.contains(e.target as Node))
				menuOpen = false;
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				menuOpen = false;
				ref?.querySelector<HTMLButtonElement>('[data-testid=user-menu]')?.focus();
			}
		};
		document.addEventListener('keydown', onKeyDown);
		document.addEventListener('mousedown', onClick);
		return () => {
			document.removeEventListener('mousedown', onClick);
			document.removeEventListener('keydown', onKeyDown);
		};
	});

	$effect(() => {
		const anchor = ref;
		const menu = popup;
		if (!menuOpen || !anchor || !menu)
			return;
		const place = () => {
			const naturalLeft = anchor.getBoundingClientRect().right - menu.getBoundingClientRect().width;
			const left = Math.max(16, Math.min(naturalLeft, window.innerWidth - menu.getBoundingClientRect().width - 16));
			popupOffset = left - naturalLeft;
		};
		place();
		const observer = new ResizeObserver(place);
		observer.observe(anchor);
		observer.observe(menu);
		window.addEventListener('resize', place);
		window.addEventListener('scroll', place, true);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', place);
			window.removeEventListener('scroll', place, true);
		};
	});

	function openSection(section: ProfileSection) {
		menuOpen = false;
		onOpenProfile(section);
	}

	function handleLogout() {
		menuOpen = false;
		if (!onLogout)
			return;
		if (dirtyWork)
			dirtyWork.request(() => void onLogout());
		else
			void onLogout();
	}
</script>

<header bind:offsetHeight={height} class="ui-app-header" data-testid="app-header">
	<Button variant="ghost" size="icon" class="ui-app-header-navigation" id="app-navigation-toggle" data-testid="navigation-toggle" onclick={onToggleNavigation} aria-label={navigationOpen ? $t('sidebar.hide') : $t('sidebar.show')} aria-expanded={navigationOpen} aria-controls="app-sidebar">
		{#if navigationOpen}<PanelLeftClose class="h-4 w-4" />{:else}<PanelLeft class="h-4 w-4" />{/if}
	</Button>
	<div class="ui-app-header-actions" data-testid="header-actions">
		<LanguageSelector />
		<div bind:this={ref} class="relative">
			<button
				type="button"
				data-testid="user-menu"
				onclick={() => (menuOpen = !menuOpen)}
				class="ui-app-header-profile control-focus"
				title={`${actor.name} · ${$t(actor.subtitleKey)}`}
				aria-label={$t('account.profile.openProfile')}
				aria-haspopup="menu"
				aria-expanded={menuOpen || profileOpen}
				aria-controls={menuOpen ? uid : undefined}
			>
				<PersonAvatar name={actor.name} initials={actor.initials} photoUrl={academicContext.shellReady ? actor.photoUrl : null} size="md" />
				<span class="ui-app-header-profile-label"><span class="text-xs font-semibold">{actor.name}</span><span class="text-xs text-muted-foreground">{$t(actor.subtitleKey)}</span></span>
				<ChevronDown class={cn('hidden h-3.5 w-3.5 text-muted-foreground transition-transform sm:inline-block', menuOpen && 'rotate-180')} />
			</button>
			{#if menuOpen}
				<div
					bind:this={popup}
					id={uid}
					role="menu"
					data-testid="user-menu-dropdown"
					style:translate={`${popupOffset}px 0`}
					class="absolute right-0 top-full z-50 mt-2 max-h-[calc(100dvh-5rem)] w-56 overflow-y-auto rounded-2xl border border-border bg-card shadow-panel animate-fade-in"
				>
					<div class="border-b border-border/70 px-4 py-2.5">
						<p class="truncate text-xs font-semibold text-foreground">{actor.name}</p>
						<p class="truncate text-xs text-muted-foreground">{$t(actor.subtitleKey)}</p>
					</div>
					<div class="py-1">
						<button type="button" role="menuitem" data-testid="user-menu-profile" onclick={() => openSection('profile')} class="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-foreground transition-colors hover:bg-secondary/60">
							<User class="h-4 w-4 text-muted-foreground" />
							<span>{$t('account.settings.tab.profile')}</span>
						</button>
						<button type="button" role="menuitem" data-testid="user-menu-notifications" onclick={() => openSection('notifications')} class="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-foreground transition-colors hover:bg-secondary/60">
							<Bell class="h-4 w-4 text-muted-foreground" />
							<span>{$t('account.settings.tab.notifications')}</span>
						</button>
						<button type="button" role="menuitem" data-testid="user-menu-security" onclick={() => openSection('security')} class="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-foreground transition-colors hover:bg-secondary/60">
							<Shield class="h-4 w-4 text-muted-foreground" />
							<span>{$t('account.settings.tab.security')}</span>
						</button>
						{#if canTransfer}
							<a role="menuitem" data-testid="user-menu-ownership" href={resolve('/account/school-ownership')} onclick={() => menuOpen = false} class="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-foreground transition-colors hover:bg-secondary/60">
								<Crown class="h-4 w-4 shrink-0 text-muted-foreground" />
								<span>{$t('account.schoolOwnership')}</span>
							</a>
						{/if}
						<a role="menuitem" data-testid="user-menu-support" href={resolve('/support') + (schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '')} onclick={() => menuOpen = false} class="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-foreground transition-colors hover:bg-secondary/60">
							<HeartHandshake class="h-4 w-4 shrink-0 text-muted-foreground" />
							<span>{$t('account.support')}</span>
						</a>
					</div>
					{#if onLogout}
						<div class="border-t border-border/70 py-1">
							<button type="button" role="menuitem" data-testid="user-menu-signout" onclick={handleLogout} class="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-destructive transition-colors hover:bg-destructive/10">
								<LogOut class="h-4 w-4" />
								<span>{$t('auth.signOut')}</span>
							</button>
						</div>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</header>
