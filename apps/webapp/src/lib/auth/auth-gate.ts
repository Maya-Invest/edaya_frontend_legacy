import { readPreference, writePreference } from '$lib/preferences/storage';

const AUTH_GATE_KEY = 'edaya:auth-gate';

export function markAuthGatePassed(): void {
	writePreference('session', AUTH_GATE_KEY, '1');
}

export function hasAuthGatePassed(): boolean {
	return readPreference('session', AUTH_GATE_KEY) === '1';
}

export function clearAuthGate(): void {
	writePreference('session', AUTH_GATE_KEY, null);
	// A rejected cookie no longer identifies which account last used this tab.
	try {
		const storage = globalThis.sessionStorage;
		for (let i = storage.length - 1; i >= 0; i--) {
			const key = storage.key(i);
			if (key && /^edaya:(?:schoolId|yearId|periodId)(?::|$)/.test(key))
				writePreference('session', key, null);
		}
	}
	catch {
		// Storage can be disabled by the browser.
	}
}
