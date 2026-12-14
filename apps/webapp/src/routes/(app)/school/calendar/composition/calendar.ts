import type { CalendarPort } from '../application/calendar';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadCalendarEvents } from '$lib/api/school-life-data';
import { appGoto } from '$lib/navigation/app-navigation';
import { queryClient } from '$lib/queries/client';
import { ApiError } from '@maya-invest/edaya-api-client';
import { createCalendarEventOnPage, updateCalendarEventOnPage, deleteCalendarEventOnPage } from '../lib/calendar-mutations';
import { querySchoolCalendarPage } from '../lib/calendar-queries';

export function composeCalendar(): CalendarPort {
	return {
		navigate: appGoto,
		status: error => error instanceof ApiError ? error.status : undefined,
		loadCalendarEvents: (...args) => loadCalendarEvents(queryClient(), ...args),
		createCalendarEventOnPage: (...args) => createCalendarEventOnPage(getBrowserSchoolClient, ...args),
		updateCalendarEventOnPage: (...args) => updateCalendarEventOnPage(getBrowserSchoolClient, ...args),
		deleteCalendarEventOnPage: (...args) => deleteCalendarEventOnPage(getBrowserSchoolClient, ...args),
		querySchoolCalendarPage,
	};
}
