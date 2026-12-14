import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../tests/support/store';
import { route } from '../../tests/support/sveltekit-mocks';
import { createShellState } from './shell-state.svelte';

test('shell sign-out clears the session and preserves the local return path', async () => {
	const deps = await operator('PLATFORM_AUDIT_READ');
	route.href = 'http://localhost/activity?outcome=denied';
	const { state } = mountStore(() => createShellState({ ...deps, restoreLocale() {} }));
	await settle();
	expect(state.admission.status).toBe('ready');
	await state.signOut();
	await settle();
	expect(state.admission.status).toBe('anonymous');
	expect(route.pathname).toBe('/login');
	expect(route.searchParams.get('returnTo')).toBe('/activity?outcome=denied');
});
