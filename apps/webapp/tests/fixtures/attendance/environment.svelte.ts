import { writable } from 'svelte/store';

export const academicContext = $state({ schoolScopeId: 'school', scopeGeneration: 0, yearId: 'year', schools: [{ id: 'school', timeZone: 'America/Toronto' }], classes: [{ id: 'a', schoolId: 'school', name: 'Class A', attendanceMode: 'daily' }] });
export const authSession = $state({ userId: 'staff' });
export const controls = $state({ failedStudent: new URL(window.location.href).searchParams.get('fail-student'), sessionRequests: [] as Array<Record<string, unknown>>, allowed: !new URL(window.location.href).searchParams.has('denied'), failWrite: false, failRoster: false, empty: false, requests: [] as Array<{ classGroupId?: string; date: string; attendanceByStudent: Record<string, string> }> });
export const hasPermission = () => controls.allowed;
function snapshot() { return { url: new URL(window.location.href), state: window.history.state ?? {}, params: { classId: 'a' } }; }
export const page = writable(snapshot());
window.addEventListener('popstate', () => page.set(snapshot()));
export async function appGoto(href: string, options: { replaceState?: boolean; state?: object } = {}) {
	window.history[options.replaceState ? 'replaceState' : 'pushState'](options.state ?? {}, '', href);
	page.set(snapshot());
}
export const rows = [
	{ id: 's1', firstName: 'Alice', lastName: 'Tremblay' },
	{ id: 's2', firstName: 'Benjamin', lastName: 'Alexandre de la Fontaine-Montgomery' },
	{ id: 's3', firstName: 'Charlie', lastName: 'Martin' },
];
type Daily = { classGroupId?: string; date: string; attendanceByStudent: Record<string, string> };
type Entry = { studentId: string; status: string };
type Occurrence = { kind: 'lesson'; lessonSessionId: string } | { kind: 'daily'; classGroupId: string; date: string };
function saved(): Daily[] { return JSON.parse(localStorage.getItem('attendance-fixture') ?? '[]'); }
// Submitted daily calls are attendance sheets; their marks are records of that sheet.
function sheets() { return saved().map(row => ({ id: `daily:a:${row.date}`, classGroupId: 'a', schoolId: 'school', kind: 'daily', date: `${row.date}T00:00:00Z`, status: 'submitted', version: 1, draftEntries: [] })); }
function records() { return saved().flatMap(row => Object.entries(row.attendanceByStudent).map(([studentId, status]) => ({ id: `${studentId}-${row.date}`, sheetId: `daily:a:${row.date}`, studentId, status }))); }
export const sessionMarks = $state<Record<string, string>>({});
const sessionEntity = { get: async () => ({ id: 'session', classGroupId: 'a', classSubjectId: 'subject', startsAt: '2026-10-25T14:00:00Z', title: 'Mathematics' }) };
const students = () => rows.map(row => ({ id: row.id, firstName: row.firstName, lastName: row.lastName }));
const sessionRecords = () => Object.entries(sessionMarks).map(([studentId, status]) => ({ id: `server-${studentId}`, sheetId: 'lesson:session', studentId, status, workflowVersion: 1 }));
function attendanceCall(occurrence: Occurrence) {
	if (occurrence.kind === 'lesson') {
		const submitted = rows.every(row => row.id in sessionMarks);
		return { key: 'lesson:session', version: 0, submitted, entries: submitted ? [] : Object.entries(sessionMarks).map(([studentId, status]) => ({ studentId, status })), records: submitted ? sessionRecords() : [], students: students() };
	}
	const day = saved().find(row => row.date === occurrence.date);
	return { key: `daily:a:${occurrence.date}`, version: day ? 1 : 0, submitted: Boolean(day), entries: [], records: day ? records().filter(row => row.sheetId === `daily:a:${occurrence.date}`).map(row => ({ ...row, workflowVersion: 1 })) : [], students: students() };
}
async function writeLesson(entries: Entry[], request: Record<string, unknown>) {
	controls.sessionRequests.push(request);
	await new Promise(resolve => setTimeout(resolve, 150));
	if (entries.some(entry => entry.studentId === controls.failedStudent)) { controls.failedStudent = null; throw new Error('Fixture write failure'); }
	for (const entry of entries) sessionMarks[entry.studentId] = entry.status;
	return {};
}
const client = {
	queries: {
		getClassSubjectRoster: async () => ({ students: rows.map(row => ({ id: row.id })) }),
		getAttendanceCall: async ({ occurrence }: { occurrence: Occurrence }) => attendanceCall(occurrence),
	},
	entities: {
		lessonSessions: sessionEntity, assessments: sessionEntity,
		enrollments: { list: async () => { if (controls.failRoster) throw new Error('Roster unavailable'); return controls.empty ? [] : rows.map(row => ({ id: row.id, studentId: row.id, classGroupId: 'a', status: 'active' })); } },
		students: { list: async () => rows },
		attendanceSheets: { list: async () => location.pathname.includes('/timetable/') ? [] : sheets(), get: async (id: string) => sheets().find(row => row.id === id) },
		attendance: { list: async () => location.pathname.includes('/timetable/') ? sessionRecords() : records() },
		guardianLinks: { list: async () => [] }, guardians: { list: async () => [] },
	},
	commands: {
		saveAttendanceDraft: async (input: { occurrence: Occurrence; entries: Entry[] }) => writeLesson(input.entries, input),
		correctAttendanceMark: async (input: { recordId: string; status: string }) => writeLesson([{ studentId: input.recordId.replace(/^server-/, ''), status: input.status }], input),
		submitAttendance: async (input: { occurrence: Occurrence; entries: Entry[] }) => {
			if (input.occurrence.kind === 'lesson')
				return writeLesson(input.entries, input);
			const day: Daily = { classGroupId: input.occurrence.classGroupId, date: input.occurrence.date, attendanceByStudent: Object.fromEntries(input.entries.map(entry => [entry.studentId, entry.status])) };
			controls.requests.push(day);
			await new Promise(resolve => setTimeout(resolve, 100));
			if (controls.failWrite) {
				controls.failWrite = false;
				throw new Error('Save unavailable');
			}
			localStorage.setItem('attendance-fixture', JSON.stringify([...saved(), day]));
			return {};
		},
	},
};
export const getBrowserSchoolClient = () => client;
export const routeReadClient = getBrowserSchoolClient;
export const requestDocumentIssuanceMutation = async () => {};
export const attendanceSheetSourceId = () => '';
export function appPath(path: string, params: Record<string, string> = {}) {
	return path.replace('/(app)', '').replace(/\[\[?(\w+)\]?\]/g, (_, key) => encodeURIComponent(params[key] ?? ''));
}
