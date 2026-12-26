import { fmtDateFr } from '$lib/components/school/shared/drawer-constants';
import { expect, test } from 'bun:test';

test('drawer calendar days stay fixed while events follow the local clock', () => {
	expect(fmtDateFr('2026-01-01', 'en-US')).toBe('Jan 01, 2026');
	const instant = '2026-01-01T01:30:00Z';
	expect(fmtDateFr(instant, 'en-US')).toBe(new Date(instant).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' }));
});
