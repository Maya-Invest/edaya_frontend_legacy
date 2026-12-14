/** Best-effort storage for non-secret preferences, never authentication authority. */
export type PreferenceStorage = 'local' | 'session';

function browserStorage(kind: PreferenceStorage): Storage | undefined {
	return kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
}

type PreferenceTarget = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function createPreferences(storage: (kind: PreferenceStorage) => PreferenceTarget | undefined) {
	const pending = new Map<string, string | null>();

	function readPreference(kind: PreferenceStorage, key: string): string | null {
		const memoryKey = `${kind}:${key}`;
		if (pending.has(memoryKey)) {
			return pending.get(memoryKey) ?? null;
		}
		try {
			return storage(kind)?.getItem(key) ?? null;
		}
		catch {
			return null;
		}
	}

	function writePreference(kind: PreferenceStorage, key: string, value: string | null): void {
		const memoryKey = `${kind}:${key}`;
		try {
			const target = storage(kind);
			if (!target) {
				pending.set(memoryKey, value);
				return;
			}
			if (value === null) {
				target.removeItem(key);
			}
			else {
				target.setItem(key, value);
			}
			pending.delete(memoryKey);
		}
		catch {
			pending.set(memoryKey, value);
		}
	}

	return { readPreference, writePreference, dispose: () => pending.clear() };
}

export const { readPreference, writePreference, dispose: clearPendingPreferences } = createPreferences(browserStorage);
