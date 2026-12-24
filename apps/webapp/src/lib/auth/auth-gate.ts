import { clearMatchingPreferences, readPreference, writePreference } from '$lib/preferences/storage';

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
	clearMatchingPreferences('session', key => /^edaya:(?:schoolId|yearId|periodId)(?::|$)/.test(key));
}
