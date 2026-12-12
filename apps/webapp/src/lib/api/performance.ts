/** Independent build-time rollback switches for the additive read models. */
export const directoryQueries = import.meta.env.VITE_DIRECTORY_QUERIES !== 'false';
export const contextQuery = import.meta.env.VITE_CONTEXT_QUERY !== 'false';
export const timetableQuery = import.meta.env.VITE_TIMETABLE_QUERY !== 'false';

/** Enable only qualified workflows. An explicit empty list rolls all of them back. */
type WorkspaceQuery = 'shell' | 'student' | 'guardian' | 'staff' | 'attendance' | 'sheet' | 'roster' | 'subjects' | 'notes' | 'contacts' | 'placements' | 'sanctions' | 'labels' | 'logbook';
const enabled: string[] = (import.meta.env.VITE_WORKSPACE_QUERIES ?? '').split(',');
export function workspaceQuery(name: WorkspaceQuery) {
	return enabled.includes(name);
}
