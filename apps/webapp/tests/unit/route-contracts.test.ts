import type { ActionGrantsSnapshot } from '$lib/auth/types';
import { drawerTabRouteCacheKey, listPathForDetailNavigation, listRouteCacheKey } from '$lib/detail-route-patterns';
import { UrlSyncedModalsState } from '$lib/modal/modal-state.svelte';
import { writeModal } from '$lib/modal/modal-url';
import { ROUTE_MODAL_CATALOG } from '$lib/modal/route-modal-catalog';
import { NAV_MODULE_DEFS } from '$lib/navigation/nav-catalog';
import { canAccessPath, filterNavItems, findNavItemForPath } from '$lib/navigation/nav-permissions';
import { routeSurfaceBackDelta, routeSurfaceHistoryState } from '$lib/navigation/route-surface-history';
import { expect, test } from 'bun:test';
import features from '../integration/features.json';

const origin = 'https://school.test';
const catalog = new Map(features.map(row => [row.id, row]));
const context = { schoolId: 'school', classId: 'class-a' };
const links = Object.values(NAV_MODULE_DEFS).flat();
const grants: ActionGrantsSnapshot = links.flatMap(item => item.permissions ?? [])
	.map(permission => ({ permission, scopes: [{ kind: 'school' }], source: 'manual' }));

function address(id: string) {
	const endpoint = catalog.get(id)!.endpoint.replace(/^https?:\/\/[^/]+/, '');
	return new URL(endpoint.replace('[classId]', context.classId).replace(/\[\w+\]/g, 'record-2'), origin);
}

test('only an active school owner can open school ownership from Account', () => {
	const path = '/account/school-ownership';
	const owner = { permission: 'ACCESS_CONTROL_MANAGE', scopes: [{ kind: 'school' }], source: 'owner' } satisfies ActionGrantsSnapshot[number];
	expect(findNavItemForPath('/school/administration')).toBeNull();
	expect(findNavItemForPath(path)).toBeNull();
	expect(NAV_MODULE_DEFS.configuration[1]?.href).toBe('/configuration/school-preferences');
	expect(canAccessPath(path, grants, context)).toBe(false);
	expect(canAccessPath(path, [owner], {})).toBe(false);
	expect(canAccessPath(path, [owner], context)).toBe(true);
	expect(canAccessPath(path, [{ ...owner, endsAt: '2020-01-01T00:00:00Z' }], context)).toBe(false);
	expect(canAccessPath(path, [{ ...owner, scopes: [{ kind: 'student', studentId: 'a' }] }], context)).toBe(false);
});

test('sidebar web.scenario.0400', () => {
	const url = address('web.scenario.0400');
	const tools = NAV_MODULE_DEFS.tools;
	expect(tools.map(item => item.key)).toEqual(['import', 'timetable', 'assignments', 'reconciliation']);
	expect(tools.map(item => new URL(item.href, origin).pathname)).toEqual([
		url.pathname, url.pathname, url.pathname + '/teacher-assignments', url.pathname + '/finance-checks',
	]);
	expect(tools.slice(0, 2).map(item => new URL(item.href, origin).searchParams.get('task'))).toEqual(['import', 'generate-timetable']);
	expect(filterNavItems(tools, grants, context)).toEqual(tools);
	expect(filterNavItems(tools, [], context)).toEqual([]);
	expect(canAccessPath(url.pathname, grants, context)).toBe(true);
	expect(canAccessPath(url.pathname, [], context)).toBe(false);
});

for (const [id, expected] of [
	['web.configuration.grade-scales.navigation', 'config.gradeScales'],
	['web.scenario.0366', 'school.students'],
	['web.scenario.0367', 'school.guardians'],
	['web.scenario.0368', 'config.staff'],
	['web.scenario.0369', 'school.teachers'],
	['web.scenario.0370', 'school.calendar'],
	['web.scenario.0372', 'school.announcements'],
	['web.scenario.0373', 'school.familyFeedback'],
	['web.scenario.0374', 'school.events'],
	['web.scenario.0375', 'tab.students'],
	['web.scenario.0376', 'tab.timetable'],
	['web.scenario.0377', 'tab.teaching'],
	['web.scenario.0378', 'tab.evaluations'],
	['web.scenario.0379', 'tab.attendance'],
	['web.scenario.0380', 'tab.reportCards'],
	['web.scenario.0381', 'finance.fees'],
	['web.scenario.0382', 'finance.billing'],
	['web.scenario.0383', 'finance.payment'],
	['web.scenario.0385', 'config.school'],
	['web.scenario.0386', 'config.academic'],
	['web.scenario.0387', 'config.periodGrid'],
	['web.scenario.0392', 'config.notificationTemplates'],
	['web.scenario.0393', 'config.other'],
	['web.scenario.0394', 'config.permissionProfiles'],
	['web.scenario.0406', 'config.structure'],
	['web.configuration.family-feedback-templates.sidebar', 'config.familyFeedbackTemplates'],
	['web.configuration.notification-log.sidebar', 'config.notificationLog'],
	['web.administration.school.sidebar', 'config.schoolPreferences'],
] as const) {
	test(`sidebar ${id}`, () => {
		const url = address(id);
		const item = findNavItemForPath(url.pathname, context.classId);
		expect(item?.labelKey).toBe(expected);
		expect(filterNavItems(links, grants, context)).toContain(item!);
		expect(canAccessPath(url.pathname, grants, context)).toBe(true);
		// Announcements are available to every selected profile.
		const publicLink = expected === 'school.announcements';
		expect(filterNavItems(links, [], context).includes(item!)).toBe(publicLink);
		expect(canAccessPath(url.pathname, [], context)).toBe(publicLink);
	});
}

for (const [id, expected] of [
	['web.messaging.3', 'reply'],
	['web.scenario.0304', 'create'],
	['web.scenario.0306', 'create'],
	['web.scenario.0307', 'edit'],
	['web.scenario.0309', 'create'],
	['web.scenario.0310', 'create'],
	['web.scenario.0311', 'create'],
	['web.scenario.0312', 'edit-profile'],
	['web.scenario.0313', 'change-class'],
	['web.scenario.0314', 'link-guardian'],
	['web.scenario.0315', 'note'],
	['web.scenario.0316', 'add-absence'],
	['web.scenario.0317', 'add-incident'],
	['web.scenario.0318', 'edit-profile'],
	['web.scenario.0319', 'edit-profile'],
	['web.scenario.0320', 'add-permission'],
	['web.scenario.0321', 'form'],
	['web.scenario.0322', 'delete-assignment'],
	['web.scenario.0323', 'generate-document'],
	['web.scenario.0324', 'edit'],
	['web.scenario.0325', 'add-target'],
	['web.scenario.0326', 'publish'],
	['web.scenario.0327', 'edit'],
	['web.scenario.0329', 'schedule'],
	['web.scenario.0330', 'open'],
	['web.scenario.0331', 'close'],
	['web.scenario.0332', 'cancel'],
	['web.scenario.0333', 'theme'],
	['web.scenario.0334', 'publish'],
	['web.scenario.0335', 'archive'],
	['web.scenario.0336', 'edit'],
	['web.scenario.0337', 'resolve'],
	['web.scenario.0339', 'edit-subject'],
	['web.scenario.0340', 'create'],
	['web.scenario.0341', 'assign-fee'],
	['web.scenario.0342', 'payment'],
	['web.scenario.0343', 'allocate'],
	['web.scenario.0344', 'unallocate'],
	['web.scenario.0345', 'reverse'],
	['web.scenario.0346', 'refund'],
	['web.scenario.0347', 'location'],
	['web.scenario.0348', 'create-level'],
	['web.scenario.0349', 'edit-level'],
	['web.scenario.0350', 'create'],
	['web.scenario.0351', 'edit'],
	['web.scenario.0352', 'form'],
	['web.scenario.0353', 'create-subject'],
	['web.scenario.0354', 'add-chapter'],
	['web.scenario.0355', 'create'],
	['web.scenario.0356', 'edit-level'],
	['web.scenario.0358', 'phone-policy'],
	['web.scenario.0359', 'edit'],
	['web.scenario.0360', 'school-language'],
	['web.scenario.0361', 'create'],
	['web.scenario.0362', 'create'],
	['web.scenario.0363', 'create'],
	['web.scenario.0364', 'account-profile'],
	['web.scenario.0399', 'create'],
	['web.scenario.0405', 'level-grading'],
	['web.finance.restructure.7', 'payment'],
	['web.finance.restructure.8', 'assign-fee'],
	['web.report.modules.module-create', 'module-create'],
	['web.report.modules.module-edit', 'module-edit'],
	['web.report.modules.module-members', 'module-members'],
	['web.report.modules.module-delete', 'module-delete'],
	['web.report.modules.report-settings', 'report-settings'],
	['web.student-profile.school.status', 'change-status'],
	['web.student-profile.class.status', 'change-status'],
	['web.configuration.family-feedback-templates.modal.create', 'create'],
] as const) {
	test(`modal ${id}`, () => {
		const url = address(id);
		// The former report policy surface now lives in the combined level editor.
		if (id === 'web.scenario.0356')
			url.searchParams.set('modal', 'edit-level');
		const owned = ROUTE_MODAL_CATALOG.filter(entry => entry.pathnamePattern.test(url.pathname))
			.flatMap<string>(entry => [...entry.modalNames]);
		url.searchParams.set('q', 'roster');
		url.searchParams.set('modalTarget', 'target-1');
		const state = new UrlSyncedModalsState({
			getUrl: () => url,
			allowed: () => owned,
			owned: () => owned,
			allowedSteps: () => [],
			allowedTabs: () => [],
		});
		state.hydrate();
		expect(state.isOpen(expected)).toBe(true);
		expect(state.target).toBe('target-1');
		url.searchParams.set('modalTarget', 'target-2');
		state.hydrate();
		expect(state.target).toBe('target-2');
		url.href = new URL(writeModal(url, null), origin).href;
		state.hydrate();
		expect(state.active).toBeNull();
		expect(state.target).toBeNull();
		expect(url.search).toBe('?q=roster');
	});
}

for (const [id, expected] of [
	['web.scenario.0092', '/classes/class-a/students'],
	['web.scenario.0093', '/classes/class-a/students'],
	['web.scenario.0094', '/classes/class-a/students'],
	['web.scenario.0095', '/classes/class-a/students'],
	['web.scenario.0096', '/classes/class-a/students'],
	['web.scenario.0097', '/classes/class-a/students'],
	['web.scenario.0098', '/classes/class-a/students'],
	['web.scenario.0099', '/classes/class-a/students'],
	['web.scenario.0200', '/configuration/structure/classes'],
	['web.scenario.0201', '/configuration/structure/classes'],
	['web.scenario.0209', '/configuration/structure/subjects'],
	['web.scenario.0210', '/configuration/structure/subjects'],
	['web.scenario.0213', '/configuration/notifications'],
	['web.scenario.0217', '/classes/class-a/attendance'],
	['web.scenario.0219', '/classes/class-a/report-cards'],
	['web.scenario.0221', '/classes/class-a/evaluations'],
	['web.scenario.0222', '/classes/class-a/evaluations'],
	['web.scenario.0224', '/classes/class-a/students'],
	['web.scenario.0225', '/classes/class-a/students'],
	['web.scenario.0227', '/classes/class-a/students'],
	['web.scenario.0228', '/classes/class-a/students'],
	['web.scenario.0229', '/classes/class-a/students'],
	['web.scenario.0230', '/classes/class-a/students'],
	['web.scenario.0231', '/classes/class-a/students'],
	['web.scenario.0233', '/classes/class-a/teaching'],
	['web.scenario.0234', '/classes/class-a/teaching'],
	['web.scenario.0236', '/classes/class-a/timetable'],
	['web.scenario.0237', '/classes/class-a/timetable'],
	['web.scenario.0238', '/classes/class-a/timetable'],
	['web.scenario.0244', '/finance/billing'],
	['web.scenario.0246', '/account/inbox'],
	['web.scenario.0251', '/school/family-feedback'],
	['web.scenario.0252', '/school/family-feedback'],
	['web.scenario.0253', '/school/family-feedback'],
	['web.scenario.0254', '/school/family-feedback'],
	['web.scenario.0256', '/school/announcements'],
	['web.scenario.0258', '/school/teachers'],
	['web.scenario.0259', '/school/teachers'],
	['web.scenario.0260', '/school/teachers'],
	['web.scenario.0261', '/school/teachers'],
	['web.scenario.0262', '/school/teachers'],
	['web.scenario.0263', '/school/teachers'],
	['web.scenario.0264', '/school/teachers'],
	['web.scenario.0266', '/school/students'],
	['web.scenario.0267', '/school/students'],
	['web.scenario.0269', '/school/students'],
	['web.scenario.0271', '/school/students'],
	['web.scenario.0272', '/school/students'],
	['web.scenario.0282', '/school/staff'],
	['web.scenario.0283', '/school/staff'],
	['web.scenario.0285', '/school/events'],
	['web.configuration.permission-profiles.detail.navigation', '/configuration/permission-profiles'],
	['web.finance.restructure.3', '/finance/fees'],
	['web.finance.restructure.4', '/finance/billing'],
	['web.finance.restructure.5', '/finance/billing'],
	['web.subject-enrollment.roster.navigation', '/classes/class-a/teaching'],
	['web.student-profile.class.enrollments', '/classes/class-a/students'],
	['web.configuration.notification-log.record', '/configuration/notification-log'],
] as const) {
	test(`drawer ${id}`, () => {
		const url = address(id);
		const parent = new URL(expected, origin);
		expect(listPathForDetailNavigation(url.pathname)).toBe(expected);
		expect(listRouteCacheKey(url)).toBe(listRouteCacheKey(parent));
		expect(drawerTabRouteCacheKey(url)).not.toBe(drawerTabRouteCacheKey(parent));
		expect(drawerTabRouteCacheKey(new URL(`${url.pathname}?modal=edit`, origin))).toBe(drawerTabRouteCacheKey(url));
		expect(routeSurfaceBackDelta({}, expected)).toBeNull();
		expect(routeSurfaceBackDelta(routeSurfaceHistoryState(expected), expected)).toBe(-1);
	});
}
