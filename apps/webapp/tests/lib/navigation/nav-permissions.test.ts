import type { ActionGrantsSnapshot, PermissionCode } from '$lib/auth/types';
import {
	CONFIG_NAV_DEFS,
	NAV_MODULE_DEFS,
	SCHOOL_NAV_DEFS,
} from '$lib/navigation/nav-catalog';
import {
	canAccessPath,
	COORDINATOR_NAV_PERMISSIONS,
	EDUCATOR_NAV_PERMISSIONS,
	filterNavItems,
	TEACHER_NAV_PERMISSIONS,
	visibleNavModuleKeys,
} from '$lib/navigation/nav-permissions';
import { describe, expect, it } from 'bun:test';

function mockGrants(permissions: readonly PermissionCode[]): ActionGrantsSnapshot {
	return permissions.map(permission => ({ permission, scopes: [{ kind: 'school' }], source: 'manual' }));
}

const teacherGrants = mockGrants(TEACHER_NAV_PERMISSIONS);
const coordinatorGrants = mockGrants(COORDINATOR_NAV_PERMISSIONS);
const educatorGrants = mockGrants(EDUCATOR_NAV_PERMISSIONS);
const elevatedGrants = mockGrants(Object.values(NAV_MODULE_DEFS).flatMap(items => items.flatMap(item => item.permissions ?? [])));
const schoolCtx = { schoolId: 'sch1', classId: '6a' };

describe('nav-permissions — professeur (phase 3.2)', () => {
	it('shows Inbox, school and classes modules', () => {
		expect(visibleNavModuleKeys(teacherGrants, schoolCtx)).toEqual(['inbox', 'school', 'classes']);
	});

	it('keeps personal announcements visible while hiding administrative entries', () => {
		const schoolKeys = filterNavItems(SCHOOL_NAV_DEFS, teacherGrants).map(item => item.key);
		expect(schoolKeys).toEqual([
			'students',
			'guardians',
			'calendar',
			'announcements',
			'events',
		]);
		expect(schoolKeys).not.toContain('staff');
		expect(schoolKeys).toContain('announcements');

		expect(filterNavItems(NAV_MODULE_DEFS.finance, teacherGrants)).toHaveLength(0);
		expect(filterNavItems(NAV_MODULE_DEFS.configuration, teacherGrants)).toHaveLength(0);
	});

	it('shows all class tabs for the dev teacher profile', () => {
		expect(filterNavItems(NAV_MODULE_DEFS.classes, teacherGrants, { schoolId: 'sch1' })).toHaveLength(6);
	});

	it('blocks finance URLs and allows dashboard', () => {
		expect(canAccessPath('/dashboard', teacherGrants)).toBe(true);
		expect(canAccessPath('/school/students', teacherGrants)).toBe(true);
		expect(canAccessPath('/finance/billing', teacherGrants)).toBe(false);
		expect(canAccessPath('/school/announcements', teacherGrants)).toBe(true);
	});
});

describe('nav-permissions — prof principal (phase 3.3)', () => {
	it('shows Inbox, school, classes, tools and configuration modules', () => {
		expect(visibleNavModuleKeys(coordinatorGrants, schoolCtx)).toEqual([
			'inbox',
			'school',
			'classes',
			'tools',
			'configuration',
		]);
	});

	it('shows full school menu including staff and announcements', () => {
		const schoolKeys = filterNavItems(SCHOOL_NAV_DEFS, coordinatorGrants).map(item => item.key);
		expect(schoolKeys).toEqual([
			'students',
			'guardians',
			'staff',
			'teachers',
			'calendar',
			'announcements',
			'events',
		]);
	});

	it('shows configuration entries except finance', () => {
		expect(filterNavItems(NAV_MODULE_DEFS.finance, coordinatorGrants)).toHaveLength(0);
		expect(filterNavItems(CONFIG_NAV_DEFS, coordinatorGrants).map(item => item.key)).toEqual([
			'school',
			'academic',
			'periodGrid',
			'gradeScales',
			'structure',
			'notificationTemplates',
			'notificationLog',
			'other',
			'permissionProfiles',
		]);
	});

	it('allows staff and configuration URLs', () => {
		expect(canAccessPath('/school/staff', coordinatorGrants)).toBe(true);
		expect(canAccessPath('/school/announcements', coordinatorGrants)).toBe(true);
		expect(canAccessPath('/finance/billing', coordinatorGrants)).toBe(false);
	});
});

describe('nav-permissions — éducateur (phase 3.4)', () => {
	it('shows Inbox, school and classes', () => {
		expect(visibleNavModuleKeys(educatorGrants, schoolCtx)).toEqual(['inbox', 'school', 'classes']);
	});

	it('shows personal announcements alongside permitted school entries', () => {
		const schoolKeys = filterNavItems(SCHOOL_NAV_DEFS, educatorGrants).map(item => item.key);
		expect(schoolKeys).toEqual(['students', 'guardians', 'announcements', 'events']);
		expect(canAccessPath('/school/calendar', educatorGrants)).toBe(false);
	});

	it('blocks staff, finance and configuration URLs', () => {
		expect(canAccessPath('/school/staff', educatorGrants)).toBe(false);
		expect(canAccessPath('/configuration/academic', educatorGrants)).toBe(false);
		expect(canAccessPath('/finance/fees', educatorGrants)).toBe(false);
		expect(canAccessPath('/finance/billing', educatorGrants)).toBe(false);
	});
});

describe('nav-permissions — directeur (phase 3.1)', () => {
	it('shows every module when those actions are granted', () => {
		expect(visibleNavModuleKeys(elevatedGrants, schoolCtx)).toHaveLength(6);
		expect(filterNavItems(SCHOOL_NAV_DEFS, elevatedGrants)).toHaveLength(SCHOOL_NAV_DEFS.length);
	});

	it('allows finance URLs when those actions are granted', () => {
		expect(canAccessPath('/finance/billing', elevatedGrants)).toBe(true);
		expect(canAccessPath('/finance/fees', elevatedGrants)).toBe(true);
		expect(canAccessPath('/finance/payment', elevatedGrants)).toBe(true);
		expect(canAccessPath('/finance/reconciliation', elevatedGrants)).toBe(true);
	});
});

describe('nav-permissions — comptable', () => {
	const accountantGrants = mockGrants(['FINANCIAL_CONFIG_READ', 'PAYMENT_READ']);

	it('allows finance URLs', () => {
		expect(canAccessPath('/finance/billing', accountantGrants)).toBe(true);
		expect(canAccessPath('/finance/fees', accountantGrants)).toBe(true);
		expect(canAccessPath('/finance/payment', accountantGrants)).toBe(true);
		expect(canAccessPath('/finance/reconciliation', accountantGrants)).toBe(false);
	});
});

describe('personal communications without administrative grants', () => {
	it('keeps inbox and own announcements reachable without inventing school grants', () => {
		expect(filterNavItems(SCHOOL_NAV_DEFS, []).map(item => item.key)).toEqual(['announcements']);
		expect(canAccessPath('/school/announcements', [])).toBe(true);
		expect(canAccessPath('/account/inbox', [])).toBe(true);
		expect(filterNavItems(NAV_MODULE_DEFS.inbox, []).map(item => item.key)).toEqual(['personal']);
		expect(canAccessPath('/school/staff', [])).toBe(false);
		expect(canAccessPath('/finance/billing', [])).toBe(false);
	});
});

it('keeps grade-scale authority out of Other configuration and allows legacy redirects', () => {
	const grants = mockGrants(['REPORT_CARD_CONFIGURE']);
	expect(filterNavItems(CONFIG_NAV_DEFS, grants).map(row => row.key)).toContain('gradeScales');
	expect(filterNavItems(CONFIG_NAV_DEFS, grants).map(row => row.key)).not.toContain('other');
	expect(canAccessPath('/configuration/grade-scales', grants)).toBe(true);
	expect(canAccessPath('/configuration/other/grade-scales', grants)).toBe(true);
});

it('keeps report configuration accessible through Levels and Classes with its own permission', () => {
	const reportGrants = mockGrants(['REPORT_CARD_CONFIGURE']);
	expect(filterNavItems(CONFIG_NAV_DEFS, reportGrants).map(item => item.key)).toEqual(['gradeScales', 'structure']);
	for (const path of ['/configuration/report-cards/template', '/configuration/structure/details/report-cards/template']) {
		expect(canAccessPath(path, reportGrants)).toBe(true);
		expect(canAccessPath(path, mockGrants(['SCHOOL_STRUCTURE_READ']))).toBe(false);
	}
	expect(canAccessPath('/configuration/structure/details', reportGrants)).toBe(true);
});

describe('independent assessment and mark capabilities', () => {
	it.each(['ASSESSMENT_READ', 'ASSESSMENT_MANAGE', 'GRADE_READ', 'GRADE_MANAGE'] as const)('lets %s reach the assessment workspace', (permission) => {
		const grants: ActionGrantsSnapshot = [{ permission, source: 'manual', scopes: [{ kind: 'subject', gradeLevelId: 'grade', classGroupId: '6a', subjectId: 'math' }] }];
		expect(canAccessPath('/classes/6a/evaluations', grants)).toBe(true);
		expect(canAccessPath('/classes/6a/evaluations/quiz/details', grants)).toBe(true);
	});
	it('does not grant assessment navigation through unrelated capabilities', () => {
		expect(canAccessPath('/classes/6a/evaluations', mockGrants(['CLASS_READ']))).toBe(false);
		expect(canAccessPath('/classes/6a/evaluations', [])).toBe(false);
	});
});

it('exposes family feedback templates in configuration for feedback campaign roles only', () => {
	const feedbackGrants = mockGrants(['FAMILY_FEEDBACK_CAMPAIGN_MANAGE']);
	expect(filterNavItems(CONFIG_NAV_DEFS, feedbackGrants).map(item => item.key)).toEqual(['familyFeedbackTemplates']);
	expect(canAccessPath('/configuration/family-feedback-templates', feedbackGrants)).toBe(true);
	expect(canAccessPath('/configuration/family-feedback-templates', coordinatorGrants)).toBe(false);
});

it('gates the notification log on its own read permission', () => {
	const logGrants = mockGrants(['NOTIFICATION_LOG_READ']);
	expect(filterNavItems(CONFIG_NAV_DEFS, logGrants).map(item => item.key)).toEqual(['notificationLog']);
	expect(canAccessPath('/configuration/notification-log', logGrants)).toBe(true);
	expect(canAccessPath('/configuration/notification-log/delivery-1', logGrants)).toBe(true);

	const settingsOnly = mockGrants(['SCHOOL_LIFECYCLE_MANAGE']);
	expect(filterNavItems(CONFIG_NAV_DEFS, settingsOnly).map(item => item.key)).not.toContain('notificationLog');
	expect(canAccessPath('/configuration/notification-log', settingsOnly)).toBe(false);
	expect(canAccessPath('/configuration/notification-log/delivery-1', settingsOnly)).toBe(false);
});

it('matches the tools menu to each staff profile and protects direct links', () => {
	const keys = (permissions: PermissionCode[]) => filterNavItems(NAV_MODULE_DEFS.tools, mockGrants(permissions), schoolCtx).map(item => item.key);
	expect(keys(['TIMETABLE_MANAGE'])).toEqual(['timetable']);
	expect(keys(['STUDENT_MANAGE'])).toEqual(['import']);
	expect(keys(['PAYMENT_RECORD'])).toEqual(['import']);
	expect(keys(['STAFF_READ'])).toEqual(['assignments']);
	expect(keys(['FINANCIAL_REPORT_READ'])).toEqual(['reconciliation']);
	expect(keys([])).toEqual([]);
	expect(canAccessPath('/configuration/tools', mockGrants(['TIMETABLE_MANAGE']), schoolCtx)).toBe(true);
	expect(canAccessPath('/configuration/tools/teacher-assignments', mockGrants(['TIMETABLE_MANAGE']), schoolCtx)).toBe(false);
});

describe('class links with scoped access', () => {
	it('requires a grant that covers the linked class in the active year', () => {
		const grants: ActionGrantsSnapshot = [
			{ permission: 'STUDENT_READ', source: 'assignment', academicYearId: 'current', scopes: [{ kind: 'class_group', classGroupId: '6a' }] },
			{ permission: 'STUDENT_READ', source: 'manual', academicYearId: 'prior', scopes: [{ kind: 'school' }] },
		];
		const context = { schoolId: 'school', academicYearId: 'current' };
		expect(canAccessPath('/classes/6a/students', grants, context)).toBe(true);
		expect(canAccessPath('/classes/6b/students', grants, context)).toBe(false);
		expect(canAccessPath('/classes/6b/students/pupil/profile', grants, { ...context, classId: '6a' })).toBe(false);
		expect(canAccessPath('/classes/6b/students', grants, { ...context, academicYearId: 'prior' })).toBe(true);
	});

	it('keeps subject navigation within the assigned class', () => {
		const grants: ActionGrantsSnapshot = [
			{ permission: 'GRADE_READ', source: 'assignment', scopes: [{ kind: 'subject', gradeLevelId: 'grade', classGroupId: '6a', subjectId: 'math' }] },
		];
		expect(canAccessPath('/classes/6a/evaluations', grants)).toBe(true);
		expect(canAccessPath('/classes/6b/evaluations', grants)).toBe(false);
	});
});
