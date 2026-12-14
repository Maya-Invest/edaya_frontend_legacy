import type { PageQueryRequest } from '$lib/queries/page-status';
import type { TeachingDirectory } from '../application/teaching';
import type { TeachingPageSlice } from './teaching-helpers';
import { resolvePageLoad } from '$lib/queries/page-status';
import { emptyTeachingSlice, teachingClassIdFromUrl } from './teaching-helpers';

export async function loadTeachingSlice(directory: TeachingDirectory, classId: string, signal?: AbortSignal): Promise<TeachingPageSlice> {
	const subjects = await directory.subjects(classId, signal);
	return { classId, subjects };
}

export function queryTeachingListPage(directory: TeachingDirectory) {
	return (url: URL, request?: PageQueryRequest) => {
		const classId = teachingClassIdFromUrl(url) ?? '';
		return resolvePageLoad(url, {
			empty: () => emptyTeachingSlice(classId),
			load: signal => classId ? loadTeachingSlice(directory, classId, signal) : Promise.resolve(emptyTeachingSlice(classId)),
			hasItems: () => true,
		}, request);
	};
}
