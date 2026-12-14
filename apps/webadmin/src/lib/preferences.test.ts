import { expect, test } from 'bun:test';
import { flushSync } from 'svelte';
import { mountStore } from '../../tests/support/store';
import { createLocale } from './locale.svelte';
import { createThemeStore } from './theme-store.svelte';

test('locale restoration, fallback and disposal affect only one administration', () => {
	const events: string[] = [];
	const a = createLocale({ read: () => 'en', language: value => events.push(value), write: value => events.push(`save-${value}`) });
	const b = createLocale({
		read: () => { throw new Error('blocked'); },
		write: () => { throw new Error('blocked'); },
		language: () => {},
	});
	a.restoreLocale();
	b.restoreLocale();
	expect(a.t('Yes', 'Oui')).toBe('Yes');
	expect(b.t('Yes', 'Oui')).toBe('Oui');
	expect(a.timestamp('2026-12-13')).not.toBe(b.timestamp('2026-12-13'));
	a.selectLocale('invalid');
	a.selectLocale('fr');
	b.selectLocale('en');
	expect(events).toEqual(['en', 'fr', 'save-fr']);
	expect(b.ui.locale).toBe('en');
	a.selectLocale('en');
	a.dispose();
	expect(a.ui.locale).toBe('fr');
	expect(b.ui.locale).toBe('en');
});

test('each theme restores its own preferences and stops rendering on unmount', () => {
	const calls: string[] = [];
	const first = mountStore(() => createThemeStore({
		palette: 'default',
		dark: () => true,
		apply: (...values) => calls.push(values.join('/')),
		remember: (key, value) => calls.push(`${key}=${value}`),
	}));
	const second = mountStore(() => createThemeStore({ dark: () => false, apply() {}, remember() {} }));
	first.state.select('light');
	first.state.selectPalette('edaya');
	first.state.select('unknown');
	flushSync();
	expect(calls).toEqual(['system/default/dark', 'edaya-admin-theme=light', 'edaya-admin-palette=edaya', 'light/edaya/light']);
	expect(second.state.choice).toBe('system');
	first.dispose();
	first.state.select('dark');
	flushSync();
	expect(calls).not.toContain('dark/edaya/dark');
});
