import type { StudentDetailHost } from '../lib/student-detail-host';
import { studentAttendance } from '$lib/composition/attendance';
import { createStudentDocuments } from '../composition/documents';
import { enrollmentDependencies } from '../composition/enrollment';
import { gradeHistory, historyScope } from '../composition/history';
import { createStudentIncidents } from '../composition/incidents';
import { profileDependencies } from '../composition/profile';
import { studentReports } from '../composition/reports';
import {
	setStudentAttendanceTabState,
	StudentAttendanceTabState,
} from './(tabs)/attendance/student-attendance-tab.svelte';
import {
	setStudentDocumentsTabState,
	StudentDocumentsTabState,
} from './(tabs)/documents/student-documents-tab.svelte';
import {
	setStudentEnrollmentsTabState,
	StudentEnrollmentsTabState,
} from './(tabs)/enrollments/student-enrollments-tab.svelte';
import {
	setStudentFinanceTabState,
	StudentFinanceTabState,
} from './(tabs)/finances/student-finance-tab.svelte';
import {
	setStudentGradesTabState,
	StudentGradesTabState,
} from './(tabs)/grades/student-grades-tab.svelte';
import {
	setStudentIncidentsTabState,
	StudentIncidentsTabState,
} from './(tabs)/incidents/student-incidents-tab.svelte';
import {
	setStudentProfileTabState,
	StudentProfileTabState,
} from './(tabs)/profile/student-profile-tab.svelte';
import {
	setStudentReportCardTabState,
	StudentReportCardTabState,
} from './(tabs)/report-card/student-report-card-tab.svelte';

export interface StudentDetailTabStates {
	profile: StudentProfileTabState;
	grades: StudentGradesTabState;
	attendance: StudentAttendanceTabState;
	incidents: StudentIncidentsTabState;
	finances: StudentFinanceTabState;
	reportCard: StudentReportCardTabState;
	enrollments: StudentEnrollmentsTabState;
	documents: StudentDocumentsTabState;
}

export function createAndRegisterStudentDetailStates(
	getPage: () => StudentDetailHost,
): StudentDetailTabStates {
	const documents = createStudentDocuments();
	const reportCard = new StudentReportCardTabState(getPage, studentReports());
	const states: StudentDetailTabStates = {
		profile: new StudentProfileTabState(getPage, profileDependencies()),
		grades: new StudentGradesTabState(historyScope, gradeHistory),
		attendance: new StudentAttendanceTabState(historyScope, studentAttendance),
		incidents: new StudentIncidentsTabState(documents.actions.issue, createStudentIncidents()),
		finances: new StudentFinanceTabState(documents),
		reportCard,
		enrollments: new StudentEnrollmentsTabState(getPage, enrollmentDependencies()),
		documents: new StudentDocumentsTabState(getPage, reportCard.annual, documents),
	};

	setStudentProfileTabState(states.profile);
	setStudentGradesTabState(states.grades);
	setStudentAttendanceTabState(states.attendance);
	setStudentIncidentsTabState(states.incidents);
	setStudentFinanceTabState(states.finances);
	setStudentReportCardTabState(states.reportCard);
	setStudentEnrollmentsTabState(states.enrollments);
	setStudentDocumentsTabState(states.documents);

	return states;
}

export function clearStudentDetailTabStates(states: StudentDetailTabStates) {
	states.profile.clear();
	states.grades.clear();
	states.attendance.clear();
	states.incidents.clear();
	states.finances.clear();
	states.reportCard.clear();
	states.enrollments.clear();
	states.documents.clear();
}
