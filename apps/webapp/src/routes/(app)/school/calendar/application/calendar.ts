import type { loadCalendarEvents } from '$lib/api/school-life-data';
import type { BoundOperation } from '$lib/application/school-operations';
import type { createCalendarEventOnPage, updateCalendarEventOnPage, deleteCalendarEventOnPage } from '../lib/calendar-mutations';
import type { querySchoolCalendarPage } from '../lib/calendar-queries';

export interface CalendarPort {
	status: (error: unknown) => number | undefined;
	loadCalendarEvents: BoundOperation<typeof loadCalendarEvents>;
	createCalendarEventOnPage: typeof createCalendarEventOnPage;
	updateCalendarEventOnPage: typeof updateCalendarEventOnPage;
	deleteCalendarEventOnPage: typeof deleteCalendarEventOnPage;
	querySchoolCalendarPage: typeof querySchoolCalendarPage;
}
