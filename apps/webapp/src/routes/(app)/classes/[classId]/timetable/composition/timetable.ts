import type { PlanningAccess, TimetablePort } from '../application/timetable';
import { academicContext } from '$lib/academic/context.svelte';
import { requestDocumentIssuanceMutation } from '$lib/api/mutations/documents.mutations';
import { cancelPlanningEventMutation } from '$lib/api/mutations/planning.mutations';
import { academicYearPlanningRange } from '$lib/api/planning-data';
import { routeReadClient } from '$lib/api/school-client';
import { loadCalendarEvents } from '$lib/api/school-life-data';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { formatDateInput } from '$lib/date/format';
import { appGoto, appPath } from '$lib/navigation/app-navigation';
import { currentRouteSurfaceHref, openRouteSurface, replaceRouteSurface } from '$lib/navigation/route-surface-navigation';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { hasPermission } from '$lib/permissions';
import { attendanceMembership, loadTimetableSlice } from '../adapters/timetable';

export const planningAccess: PlanningAccess = {
	navigate: appGoto,
	attendancePath: classId => appPath('/(app)/classes/[classId]/attendance', { classId }),
	replace: replaceRouteSurface,
	open: openRouteSurface,
	currentHref: currentRouteSurfaceHref,
	mode: id => academicContext.classes.find(row => row.id === id)?.attendanceMode,
	ready: () => academicContext.shellReady,
	allowed: (permission, classId) => hasPermission(permission, { classId }),
	issue: requestDocumentIssuanceMutation,
};

export const timetable: TimetablePort = {
	ready: planningAccess.ready,
	identity: () => JSON.stringify([schoolScopeIdentity(), academicContext.periodId]),
	versions: () => new RouteVersionSnapshot(['planning', 'school', 'periodDefinitions', 'enrollments', 'staff', 'students', 'guardians', 'subjects', 'schoolYearEvents', 'teachers', 'teacherUnavailabilities']),
	load: loadTimetableSlice,
	members: attendanceMembership,
	cancel: cancelPlanningEventMutation,
	yearRange: () => academicYearPlanningRange(academicContext.year),
	periodRange: () => ({
		startDate: formatDateInput(academicContext.period?.startDate ?? academicContext.year?.startDate),
		endDate: formatDateInput(academicContext.period?.endDate ?? academicContext.year?.endDate),
	}),
	async calendar(fallback, signal) {
		const { yearId, schools } = academicContext;
		return yearId ? loadCalendarEvents(routeReadClient(signal), yearId, schools[0]?.id ?? '', signal) : fallback;
	},
};
