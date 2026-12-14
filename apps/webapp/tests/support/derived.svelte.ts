// A component binding caches its value until a tracked dependency changes.
export function derivedValue<T>(read: () => T) {
	const value = $derived.by(read);
	return () => value;
}
