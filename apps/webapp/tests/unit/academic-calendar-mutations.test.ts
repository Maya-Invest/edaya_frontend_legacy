import type { CalendarPort } from '../../src/routes/(app)/configuration/academic/application/calendar';
import { testClock } from '@edaya/web-testing';
import { beforeEach, expect, mock, test } from 'bun:test';
import { executeMutation } from '../../src/lib/api/mutations/execute-mutation';
import { calendarService, trimestersForYear } from '../../src/routes/(app)/configuration/academic/application/calendar';

const saved = mock(async (record: unknown) => record);
const created = mock(async (record: unknown) => record);
const deleted = mock(async (_record: unknown) => ({ message: 'Deleted' }));
const current = { id: 'period', academicYearId: 'year', schoolId: 'school', name: 'Stored name', type: 'semester' as const, isPublished: true, startDate: '2026-09-01', endDate: '2026-12-31T23:59:59Z', createdAt: '2026-01-01T00:00:00Z' };
const refreshed = mock(async () => {});
const errors: string[] = [];
function calendar(overrides: Partial<CalendarPort> = {}) {
	const clock = testClock();
	return calendarService({
		identity: () => 'teacher:school',
		schoolId: () => 'school',
		id: clock.id,
		commit: (request, options) => executeMutation({ request, ...options }, { bump: () => {}, success: () => {}, error: message => errors.push(message), translate: key => key }),
		refresh: refreshed,
		readYear: async () => ({ ...current, id: 'year', status: 'published' }),
		readPeriod: async () => current,
		savePeriod: saved,
		saveYear: saved,
		createYear: created,
		createPeriod: created,
		deletePeriod: id => deleted({ id }),
		deleteYear: id => deleted({ id }),
		publishYear: async () => true,
		publishPeriod: async () => true,
		archiveYear: async () => true,
		...overrides,
	});
}
const fields = { name: 'Updated', startDate: '2026-09-02', endDate: '2026-12-30', type: 'semester' as const };

beforeEach(() => {
	saved.mockClear();
	created.mockClear();
	deleted.mockClear();
	refreshed.mockReset();
	refreshed.mockImplementation(async () => {});
	errors.length = 0;
});

test('updates current records while preserving publication, identity and creation metadata', async () => {
	expect(await calendar().updatePeriod('period', fields)).toBe(true);
	expect(saved.mock.calls[0]?.[0]).toEqual({ ...current, ...fields });
	expect(await calendar().updateYear('year', fields)).toBe(true);
	expect(saved.mock.calls[1]?.[0]).toMatchObject({ id: 'year', schoolId: 'school', status: 'published', createdAt: current.createdAt, name: fields.name, startDate: fields.startDate, endDate: fields.endDate });
});

test('name-only edits preserve the stored date representation', async () => {
	expect(await calendar().updatePeriod('period', { ...fields, startDate: '2026-09-01', endDate: '2026-12-31' })).toBe(true);
	expect(saved.mock.calls[0]?.[0]).toMatchObject({ startDate: current.startDate, endDate: current.endDate });
});

test('creates draft periods for the targeted year and deletes only the targeted record', async () => {
	expect(await calendar().createPeriod('other-year', fields)).toBe(true);
	expect(created.mock.calls[0]?.[0]).toMatchObject({ ...fields, schoolId: 'school', academicYearId: 'other-year', isPublished: false });
	expect(await calendar().deletePeriod('period')).toBe(true);
	expect(deleted.mock.calls[0]?.[0]).toEqual({ id: 'period' });
});

test('a refresh failure keeps a committed save successful and requests read retry without another write', async () => {
	refreshed.mockImplementation(async () => {
		throw new Error('Offline');
	});
	const failed = mock(() => {});
	expect(await calendar().updatePeriod('period', fields, { onRefreshFailed: failed })).toBe(true);
	expect(saved).toHaveBeenCalledTimes(1);
	expect(failed).toHaveBeenCalledTimes(1);
	expect(errors).toEqual(['mutation.savedRefreshFailed']);
});

test('generated trimesters remain inside unusual year ranges and never overlap', () => {
	for (const [start, end] of [['2027-01-01', '2027-12-31'], ['2027-01-01', '2027-01-01'], ['2026-09-01', '2027-07-03']]) {
		const periods = trimestersForYear(start!, end!, testClock().id);
		expect(periods[0]?.startDate).toBe(start!);
		expect(periods.at(-1)?.endDate).toBe(end!);
		for (const [index, period] of periods.entries()) {
			expect(period.startDate <= period.endDate && period.startDate >= start! && period.endDate <= end!).toBe(true);
			if (index)
				expect(period.startDate > periods[index - 1]!.endDate).toBe(true);
		}
	}
});

test('creating an academic year saves its three draft periods in order then refreshes once', async () => {
	const id = await calendar().createYear('2026-09-01', '2027-07-03', { name: ' Custom ', shortName: 'Year' });
	expect(created.mock.calls[0]![0]).toMatchObject({ id, name: 'Custom', shortName: 'Year', schoolId: 'school' });
	expect(created).toHaveBeenCalledTimes(4);
	for (const [index, [row]] of created.mock.calls.slice(1).entries()) {
		expect(row).toMatchObject({ academicYearId: id, name: `Trimestre ${index + 1}`, type: 'trimester', isPublished: false });
	}
	expect(refreshed).toHaveBeenCalledTimes(1);
});

test('scope loss after a read does not submit a calendar update under a different actor', async () => {
	let actor = 'first';
	const api = calendar({
		identity: () => actor,
		readPeriod: async () => {
			actor = 'second';
			return current;
		},
	});
	expect(await api.updatePeriod('period', fields)).toBe(false);
	expect(saved).not.toHaveBeenCalled();
	expect(refreshed).not.toHaveBeenCalled();
	expect(errors).toEqual([]);
});

test('a scope change after creating the year prevents further draft writes', async () => {
	let school = 'first';
	const api = calendar({
		identity: () => school,
		createYear: async () => {
			school = 'second';
			return true;
		},
	});
	expect(await api.createYear('2026-09-01', '2027-07-03')).toBeNull();
	expect(created).not.toHaveBeenCalled();
	expect(refreshed).not.toHaveBeenCalled();
});

test('publishing targets the selected year and refreshes only after success', async () => {
	const publishYear = mock(async (_id: string) => true);
	const service = calendar({ publishYear });
	expect(await service.publishYear('selected')).toBe(true);
	expect(publishYear.mock.calls).toEqual([['selected']]);
	expect(refreshed).toHaveBeenCalledTimes(1);
});
