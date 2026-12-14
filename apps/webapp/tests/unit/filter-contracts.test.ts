import * as filters from '$lib/list/list-url-filters';
import { expect, test } from 'bun:test';
import features from '../integration/features.json';

function filter<T extends Record<string, string>>(id: string, read: (url: URL) => T, write: (url: URL, values: T) => string, key: keyof T & string, value: string) {
	test(`restore and reset ${id}`, () => {
		const url = new URL(features.find(row => row.id === id)!.endpoint, 'https://school.test');
		url.searchParams.set('other', 'kept');
		const defaults = read(url);
		const next = new URL(write(url, { ...defaults, [key]: value }), url);
		expect(next.pathname).toBe(url.pathname);
		expect(next.searchParams.get(key)).toBe(value);
		expect(String(read(next)[key])).toBe(value);
		const reset = new URL(write(next, defaults), next);
		expect(reset.searchParams.has(key)).toBe(false);
		expect(reset.searchParams.get('other')).toBe('kept');
		expect(read(reset)).toEqual(defaults);
	});
}

filter('web.scenario.0022', filters.readStudentListFilters, filters.writeStudentListFilters, 'class', '6e');
filter('web.scenario.0023', filters.readStudentListFilters, filters.writeStudentListFilters, 'status', 'archived');
filter('web.scenario.0024', filters.readStudentListFilters, filters.writeStudentListFilters, 'sort', 'name');
filter('web.scenario.0042', filters.readGuardianListFilters, filters.writeGuardianListFilters, 'q', 'Awa Ba');
filter('web.scenario.0062', filters.readCalendarListFilters, filters.writeCalendarListFilters, 'type', 'exam');
filter('web.scenario.0069', filters.readAnnouncementListFilters, filters.writeAnnouncementListFilters, 'status', 'published');
filter('web.scenario.0075', filters.readFamilyFeedbackListFilters, filters.writeFamilyFeedbackListFilters, 'status', 'closed');
filter('web.scenario.0090', filters.readClassStudentListFilters, filters.writeClassStudentListFilters, 'status', 'active');
filter('web.scenario.0101', filters.readPlanningListFilters, filters.writePlanningListFilters, 'week', '2026-12-07');
filter('web.scenario.0106', filters.readTeachingListFilters, filters.writeTeachingListFilters, 'q', 'Algebra');
filter('web.scenario.0110', filters.readClassEvaluationListFilters, filters.writeClassEvaluationListFilters, 'kind', 'quiz');
filter('web.scenario.0116', filters.readClassAttendanceListFilters, filters.writeClassAttendanceListFilters, 'completion', 'completed');
filter('web.scenario.0118', filters.readClassReportCardListFilters, filters.writeClassReportCardListFilters, 'status', 'published');
filter('web.scenario.0127', filters.readFeeListFilters, filters.writeFeeListFilters, 'category', 'books');
filter('web.scenario.0136', filters.readPaymentListFilters, filters.writePaymentListFilters, 'q', 'Awa Ba');
filter('web.scenario.0137', filters.readPaymentListFilters, filters.writePaymentListFilters, 'status', 'reversed');
filter('web.scenario.0138', filters.readPaymentListFilters, filters.writePaymentListFilters, 'class', '6e');
filter('web.scenario.0145', filters.readAcademicAdminListFilters, filters.writeAcademicAdminListFilters, 'status', 'active');
filter('web.scenario.0157', filters.readConfigSubjectListFilters, filters.writeConfigSubjectListFilters, 'gradeLevel', '6e');
filter('web.scenario.0169', filters.readDisciplineCatalogListFilters, filters.writeDisciplineCatalogListFilters, 'kind', 'reward');
filter('web.scenario.0174', filters.readPermissionProfileListFilters, filters.writePermissionProfileListFilters, 'q', 'School office');

test('debounce cancels stale navigation when filters are reset, replaced or disposed', async () => {
	const { ListFiltersState } = await import('$lib/list/list-filters-state.svelte');
	const timers = new Set<() => void>();
	const visits: string[] = [];
	const state = new ListFiltersState<{ q: string }>({
		manualDisposal: true,
		getUrl: () => new URL('https://school.test/list'),
		write: (_, values) => '/list?q=' + values.q,
		goto: href => visits.push(href),
		schedule(callback, delay) {
			expect(delay).toBe(400);
			timers.add(callback);
			return () => { timers.delete(callback); };
		},
	}, () => ({ q: '' }));
	state.setField('q', 'one');
	state.setField('q', 'two');
	expect(timers.size).toBe(1);
	for (const callback of timers) { timers.delete(callback); callback(); }
	expect(visits).toEqual(['/list?q=two']);
	state.setField('q', 'three');
	state.restore({ q: 'four' });
	expect(timers.size).toBe(0);
	state.setField('q', 'five');
	state.dispose();
	expect(timers.size).toBe(0);
	expect(visits).toEqual(['/list?q=two']);
});
