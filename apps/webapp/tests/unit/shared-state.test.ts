import { expect, test } from 'bun:test';
import { EntityVersions } from '../../src/lib/entity-versions.svelte';
import { createPreferences } from '../../src/lib/preferences/storage';
import { createPageQueryCache } from '../../src/lib/queries/page-query-cache';
import { PageQueryStatus } from '../../src/lib/queries/page-query-status.svelte';
import { ShellContext } from '../../src/lib/shell/sidebar.svelte';
import { ToastStore } from '../../src/lib/toast-store.svelte';

test('sidebar restores a local preference and unavailable storage stays isolated', () => {
	const storage = createPreferences(() => { throw new Error('unavailable'); });
	const a = new ShellContext({
		read: () => storage.readPreference('local', 'open'),
		write: value => storage.writePreference('local', 'open', value),
	});
	const b = new ShellContext({ read: () => 'false', write() {} });
	expect(a.sidebarOpen).toBe(true);
	expect(b.sidebarOpen).toBe(false);
	a.toggleSidebar();
	expect(storage.readPreference('local', 'open')).toBe('false');
	expect(storage.readPreference('session', 'open')).toBeNull();
	expect(createPreferences(() => undefined).readPreference('local', 'open')).toBeNull();
	storage.dispose();
	a.restore();
	expect(a.sidebarOpen).toBe(true);
	expect(b.sidebarOpen).toBe(false);
});

test('manual dismissal and teardown cancel timers without affecting another host', () => {
	const timers = new Map<number, () => void>();
	const a = new ToastStore((callback, ms) => {
		timers.set(ms, callback);
		return () => { timers.delete(ms); };
	});
	const b = new ToastStore();
	a.success('saved');
	a.error('retry');
	b.info('wait');
	const late = timers.get(8000)!;
	a.dismiss(a.items[0]!.id);
	expect([...timers.keys()]).toEqual([8000]);
	a.dispose();
	a.dispose();
	expect(timers.size).toBe(0);
	expect(a.items).toEqual([]);
	a.info('new');
	late();
	expect(a.items.map(item => item.message)).toEqual(['new']);
	timers.get(3200)!();
	expect(a.items).toHaveLength(0);
	expect(b.items[0]?.message).toBe('wait');
});

test('query caches, readiness and versions have independent lifetimes', () => {
	const create = () => ({ ...createPageQueryCache(), status: new PageQueryStatus(), versions: new EntityVersions() });
	const a = create();
	const b = create();
	for (const store of [a, b]) {
		store.setPageQueryCache('/a', { status: 'ready', rows: ['x'] });
		store.status.markReady('/a');
		store.versions.bump('students');
	}
	a.invalidatePageQueryCache();
	a.status.reset();
	a.versions.reset();
	expect(a.status.isReady('/a')).toBe(false);
	expect(a.getPageQueryCache('/a')).toBeUndefined();
	expect(a.versions.students).toBe(0);
	expect(b.status.isReady('/a')).toBe(true);
	expect(b.getPageQueryCache<{ status: 'ready'; rows: string[] }>('/a')).toEqual({ status: 'ready', rows: ['x'] });
	expect(b.versions.students).toBe(1);
});
