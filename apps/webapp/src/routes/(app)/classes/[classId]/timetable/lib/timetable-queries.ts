import type { PageQueryRequest } from '$lib/queries/page-status';
import type { TimetablePort } from '../application/timetable';
import { resolvePageLoad } from '$lib/queries/page-status';
import { emptyTimetableSlice } from './timetable-helpers';

export function queryTimetableListPage(classId: string, port: TimetablePort) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyTimetableSlice(classId),
		waitForShell: 'academic',
		load: async (signal) => {
			const scope = port.identity();
			const data = await port.load(classId, signal);
			if (port.identity() !== scope)
				throw new DOMException('Timetable scope changed', 'AbortError');
			return data;
		},
		hasItems: () => true,
	}, request);
}
