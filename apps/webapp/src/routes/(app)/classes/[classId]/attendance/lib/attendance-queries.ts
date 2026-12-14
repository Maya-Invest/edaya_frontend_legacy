import type { PageQueryRequest } from '$lib/queries/page-status';
import type { AttendanceDirectory } from '../application/directory';
import type { AttendancePageState } from '../attendance-page.svelte';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { emptyAttendanceSlice } from './attendance-helpers';

export async function loadAttendanceSlice(directory: AttendanceDirectory, classId: string, signal?: AbortSignal) {
	const { attendanceDays } = await directory.days(classId, signal);
	return {
		...emptyAttendanceSlice(classId),
		attendanceDays,
	};
}

export function queryAttendanceListPage(classId: string, state: AttendancePageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyAttendanceSlice(classId),
		load: async (signal) => {
			const scope = state.scope;
			const data = await loadAttendanceSlice(state.directory, classId, signal);
			signal.throwIfAborted();
			if (scope !== state.scope)
				throw new DOMException('Scope changed', 'AbortError');
			state.applySlice(classId, data);
			return data;
		},
		hasItems: listPageHasItems,
	}, request);
}
