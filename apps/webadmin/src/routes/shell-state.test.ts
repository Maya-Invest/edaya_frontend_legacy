import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../tests/support/store';
import { createShellState } from './shell-state.svelte';

test('shell sign-out clears the session and preserves the local return path', async () => {
	const deps = await operator('PLATFORM_AUDIT_READ');
	deps.navigation.url.href = 'http://localhost/activity?outcome=denied';
	const { state } = mountStore(() => createShellState({ ...deps, restoreLocale() {} }));
	await settle();
	expect(state.admission.status).toBe('ready');
	await state.signOut();
	await settle();
	expect(state.admission.status).toBe('anonymous');
	expect(deps.navigation.url.pathname).toBe('/login');
	expect(deps.navigation.url.searchParams.get('returnTo')).toBe('/activity?outcome=denied');
});

test('operator instances have independent navigation and cancellation', async () => {
	const first = await operator();
	const second = await operator();
	first.navigation.before(event => event.cancel());
	await first.navigation.go('/users', {});
	await second.navigation.go('/settings?tab=schools', {});
	expect(first.navigation.url.pathname).toBe('/');
	expect(second.navigation.url.search).toBe('?tab=schools');
});
