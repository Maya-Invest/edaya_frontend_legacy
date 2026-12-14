import type { CalendarPort } from '../application/calendar';
import { loadCalendarEvents } from '$lib/api/school-life-data';
import { queryClient } from '$lib/queries/client';
import { ApiError } from '@maya-invest/edaya-api-client';
import { createCalendarEventOnPage, updateCalendarEventOnPage, deleteCalendarEventOnPage } from '../lib/calendar-mutations';
import { querySchoolCalendarPage } from '../lib/calendar-queries';

export function composeCalendar(): CalendarPort {
	return {
		status: error => error instanceof ApiError ? error.status : undefined,
		loadCalendarEvents: (...args) => loadCalendarEvents(queryClient(), ...args),
		createCalendarEventOnPage,
		updateCalendarEventOnPage,
		deleteCalendarEventOnPage,
		querySchoolCalendarPage,
	};
}
