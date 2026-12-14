export function schedule(callback: () => void, delay: number) {
	const handle = setTimeout(callback, delay);
	return () => clearTimeout(handle);
}

export const browserSchedule = typeof window === 'undefined' ? undefined : schedule;
