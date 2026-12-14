import type { TimetablePageState } from '../timetable-page.svelte';
import { lessonAttendance } from './(tabs)/attendance/composition/lesson';
import {
	SessionAttendanceTabState,
	setSessionAttendanceTabState,
} from './(tabs)/attendance/session-attendance-tab.svelte';
import { logbookPort } from './(tabs)/logbook/composition/logbook';
import {
	SessionLogbookTabState,
	setSessionLogbookTabState,
} from './(tabs)/logbook/session-logbook-tab.svelte';

export interface SessionDetailTabStates {
	attendance: SessionAttendanceTabState;
	logbook: SessionLogbookTabState;
}

export function createAndRegisterSessionDetailStates(
	getPage: () => TimetablePageState,
): SessionDetailTabStates {
	const states: SessionDetailTabStates = {
		attendance: new SessionAttendanceTabState(getPage, lessonAttendance),
		logbook: new SessionLogbookTabState(getPage, logbookPort),
	};

	setSessionAttendanceTabState(states.attendance);
	setSessionLogbookTabState(states.logbook);

	return states;
}

export function clearSessionDetailTabStates(states: SessionDetailTabStates) {
	states.attendance.clear();
	states.logbook.clear();
}
