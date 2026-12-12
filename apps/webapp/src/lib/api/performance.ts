/** Independent build-time rollback switches for the additive read models. */
export const directoryQueries = import.meta.env.VITE_DIRECTORY_QUERIES !== 'false';
export const contextQuery = import.meta.env.VITE_CONTEXT_QUERY !== 'false';
export const timetableQuery = import.meta.env.VITE_TIMETABLE_QUERY !== 'false';
