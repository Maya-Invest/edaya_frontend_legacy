import { expect, test } from 'bun:test';
import { writable } from 'svelte/store';

const { AcademicContext } = await import('../../src/lib/academic/academic-store.svelte');

test('restores per-school selections, invalidates only on changes and releases locale listeners', () => {
	const lang = writable<'en' | 'fr'>('fr');
	let invalidations = 0;
	const store = new AcademicContext({
		lang, browser: true, readPreference: (_, key) => key === 'edaya:yearId:a' ? '2026' : null,
		writePreference: () => {}, invalidate: () => { invalidations++; },
	});
	store.setSchoolScope('a');
	expect(store.yearId).toBe('2026');
	store.setSchoolScope('a');
	expect(invalidations).toBe(1);
	store.setSchoolScope('b');
	expect(store.yearId).toBe('');
	expect(invalidations).toBe(2);
	lang.set('en');
	expect(store.uiLang).toBe('en');
	store.dispose();
	lang.set('fr');
	expect(store.uiLang).toBe('en');
	store.connect();
	store.connect();
	expect(store.uiLang).toBe('fr');
	store.dispose();
});

test('disposal drops the active school and catalog without deleting persisted selections', () => {
	const lang = writable<'en' | 'fr'>('en');
	const storage = new Map([['edaya:yearId:a', '2026'], ['edaya:periodId:a', 'fall']]);
	const create = () => new AcademicContext({
		lang, browser: true, readPreference: (_, key) => storage.get(key) ?? null,
		writePreference: () => { throw new Error('unexpected storage write'); }, invalidate() {},
	});
	const a = create();
	const b = create();
	a.setSchoolScope('a');
	b.setSchoolScope('a');
	a.studentCount = 31;
	a.shellReady = true;
	const generation = a.scopeGeneration;
	a.dispose();
	a.dispose();
	expect(a.scopeGeneration).toBe(generation + 1);
	expect([a.schoolScopeId, a.yearId, a.periodId]).toEqual(['', '', '']);
	expect(a.studentCount).toBe(0);
	expect(a.shellReady).toBe(false);
	expect(b.yearId).toBe('2026');
	a.connect();
	a.setSchoolScope('a');
	expect([a.yearId, a.periodId]).toEqual(['2026', 'fall']);
	a.dispose();
	b.dispose();
});
