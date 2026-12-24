/** Best-effort storage for non-secret preferences, never authentication authority. */
export type PreferenceStorage = 'local' | 'session';

function browserStorage(kind: PreferenceStorage): Storage | undefined {
	return kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
}

type PreferenceTarget = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'length' | 'key'>;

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

	function clearMatchingPreferences(kind: PreferenceStorage, matches: (key: string) => boolean): void {
		const prefix = `${kind}:`;
		for (const memoryKey of pending.keys()) {
			if (memoryKey.startsWith(prefix) && matches(memoryKey.slice(prefix.length)))
				writePreference(kind, memoryKey.slice(prefix.length), null);
		}
		try {
			const target = storage(kind);
			if (!target)
				return;
			for (let i = target.length - 1; i >= 0; i--) {
				const key = target.key(i);
				if (key && matches(key))
					writePreference(kind, key, null);
			}
		}
		catch {
			// Browser storage may be unavailable even when memory preferences exist.
		}
	}

	return { readPreference, writePreference, clearMatchingPreferences, dispose: () => pending.clear() };
}

export const { readPreference, writePreference, clearMatchingPreferences, dispose: clearPendingPreferences } = createPreferences(browserStorage);
