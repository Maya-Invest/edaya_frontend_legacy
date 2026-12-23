import { clearAuthGate, hasAuthGatePassed, markAuthGatePassed } from '$lib/auth/auth-gate';
import { clearPendingPreferences, readPreference, writePreference } from '$lib/preferences/storage';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

function mockSessionStorage() {
	const store = new Map<string, string>();
	const sessionStorage = {
		get length() { return store.size; },
		key: (index: number) => [...store.keys()][index] ?? null,
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => {
			store.set(key, value);
		},
		removeItem: (key: string) => {
			store.delete(key);
		},
	};

	Object.defineProperty(globalThis, 'sessionStorage', {
		configurable: true,
		value: sessionStorage,
	});
}

describe('auth-gate', () => {
	beforeEach(() => {
		mockSessionStorage();
		clearAuthGate();
	});

	afterEach(() => {
		clearAuthGate();
		clearPendingPreferences();
	});

	it('starts closed and opens after explicit sign-in', () => {
		expect(hasAuthGatePassed()).toBe(false);
		markAuthGatePassed();
		expect(hasAuthGatePassed()).toBe(true);
	});

	it('removes stale school selections with the expired session and preserves unrelated preferences', () => {
		const keys = ['edaya:schoolId:user', 'edaya:yearId', 'edaya:periodId:school', 'edaya:yearId:school'];
		for (const key of keys)
			sessionStorage.setItem(key, 'stale');
		sessionStorage.setItem('locale', 'en');
		clearAuthGate();
		for (const key of keys)
			expect(sessionStorage.getItem(key)).toBeNull();
		expect(sessionStorage.getItem('locale')).toBe('en');
	});

	it('clears in-memory school and academic selections when the browser denies storage', () => {
		Object.defineProperty(globalThis, 'sessionStorage', {
			configurable: true,
			get: () => { throw new Error('Storage unavailable'); },
		});
		const keys = ['edaya:schoolId:user', 'edaya:yearId', 'edaya:periodId:school', 'edaya:yearId:school'];
		for (const key of keys)
			writePreference('session', key, 'stale');
		writePreference('session', 'locale', 'en');
		clearAuthGate();
		for (const key of keys)
			expect(readPreference('session', key)).toBeNull();
		expect(readPreference('session', 'locale')).toBe('en');
	});

	it('still clears the login gate if the browser denies storage', () => {
		Object.defineProperty(globalThis, 'sessionStorage', {
			configurable: true,
			get: () => { throw new Error('Storage unavailable'); },
		});
		expect(hasAuthGatePassed()).toBe(false);
		markAuthGatePassed();
		expect(hasAuthGatePassed()).toBe(true);
		clearAuthGate();
		expect(hasAuthGatePassed()).toBe(false);
	});

	it('clears on logout', () => {
		markAuthGatePassed();
		clearAuthGate();
		expect(hasAuthGatePassed()).toBe(false);
	});
});
