import type { loadCalendarEvents } from '$lib/api/school-life-data';
import type { BoundOperation } from '$lib/application/school-operations';
import type { createCalendarEventOnPage, updateCalendarEventOnPage, deleteCalendarEventOnPage } from '../lib/calendar-mutations';
import type { querySchoolCalendarPage } from '../lib/calendar-queries';

export interface CalendarPort {
	navigate: (href: string, options: { replaceState: boolean; keepFocus: boolean; noScroll: boolean }) => void;
	status: (error: unknown) => number | undefined;
	loadCalendarEvents: BoundOperation<typeof loadCalendarEvents>;
	createCalendarEventOnPage: BoundOperation<typeof createCalendarEventOnPage>;
	updateCalendarEventOnPage: BoundOperation<typeof updateCalendarEventOnPage>;
	deleteCalendarEventOnPage: BoundOperation<typeof deleteCalendarEventOnPage>;
	querySchoolCalendarPage: typeof querySchoolCalendarPage;
}
