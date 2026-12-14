import type { AttendanceDirectory } from '../application/directory';
import { academicContext } from '$lib/academic/context.svelte';
import { findAttendanceDayForDate, loadAttendanceDayDetail, loadAttendanceRoster, loadClassAttendancePageData } from '$lib/api/attendance-data';
import { requestDocumentIssuanceMutation } from '$lib/api/mutations/documents.mutations';
import { routeReadClient } from '$lib/api/school-client';
import { attendanceWriter } from '$lib/composition/attendance';
import { isoToZonedDateAndTime, nowIso } from '$lib/date/format';
import { t } from '$lib/i18n';
import { createUrlSyncedModals } from '$lib/modal/modal-state.svelte';
import { replaceRouteSurface } from '$lib/navigation/route-surface-navigation';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { toast } from '$lib/toast.svelte';
import { ApiError } from '@maya-invest/edaya-api-client';
import { get } from 'svelte/store';
import { runAttendanceRouteMutation } from '../lib/attendance-route-mutation';

export const attendanceDirectory: AttendanceDirectory = {
	...attendanceWriter,
	mutate: runAttendanceRouteMutation,
	classFor: id => academicContext.classes.find(row => row.id === id),
	timeZone: id => academicContext.schools.find(row => row.id === id)?.timeZone ?? 'UTC',
	today: zone => isoToZonedDateAndTime(nowIso(), zone).date,
	roster: (id, signal) => loadAttendanceRoster(routeReadClient(signal), id),
	duplicate: (id, date, signal) => findAttendanceDayForDate(routeReadClient(signal), id, date),
	days: (id, signal) => loadClassAttendancePageData(routeReadClient(signal), id),
	detail: (id, signal) => loadAttendanceDayDetail(routeReadClient(signal), id),
	documentRequest: requestDocumentIssuanceMutation,
	loadError: error => error instanceof ApiError && error.status === 403 ? 'denied' : error instanceof ApiError && error.status === 404 ? 'unavailable' : 'error',
	translate: key => get(t)(key),
	error: message => toast.error(message),
	replaceHref: replaceRouteSurface,
	createModals: createUrlSyncedModals,
	versions: () => new RouteVersionSnapshot(['attendance', 'students', 'guardians', 'enrollments']),
};
