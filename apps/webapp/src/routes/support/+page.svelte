<script lang="ts">
	import { resolve } from '$app/paths';
	import { authSession } from '$lib/auth/session.svelte';
	import LanguageSelector from '$lib/components/layout/LanguageSelector.svelte';
	import BrandLogo from '$lib/components/ui/BrandLogo.svelte';
	import { t } from '$lib/i18n';
	import AdministrationView from '../(app)/school/administration/AdministrationView.svelte';
</script>
<main class="mx-auto min-h-screen max-w-5xl space-y-6 bg-background p-6"><header class="flex items-center justify-between"><BrandLogo /><LanguageSelector /></header>{#if !authSession.ready}<p role="status">{$t('dataState.loading')}</p>{:else if !authSession.hasAuthAccount}<a class="text-primary underline" href={resolve('/login')}>{$t('auth.signInTitle')}</a>{:else}<AdministrationView view="support" />{/if}<a class="text-primary underline" href={resolve('/account/security')}>{$t('auth.accountSecurity')}</a></main>
