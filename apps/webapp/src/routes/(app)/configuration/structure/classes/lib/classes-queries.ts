import type { PageQueryRequest } from '$lib/queries/page-status';
import type { ClassesPageState } from '../classes-page.svelte';
import type { ClassesPageSlice } from './classes-helpers';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { ApiError } from '@maya-invest/edaya-api-client';
import { classGroupIdFromUrl, emptyClassesSlice } from './classes-helpers';

export async function loadClassesSlice(state: ClassesPageState): Promise<ClassesPageSlice> {
	return {
		classCount: state.classCount,
	};
}

export function queryClassesListPage(state: ClassesPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => emptyClassesSlice(),
		load: async (signal) => {
			try {
				await state.loadStaffDirectory();
			}
			catch (error) {
				if (!(error instanceof ApiError && (error.status === 403 || error.status === 401))) {
					throw error;
				}
			}

			const data = await loadClassesSlice(state);
			signal.throwIfAborted();
			state.applySlice(data);
			return data;
		},
		hasItems: listPageHasItems,
	}, request);
}

export async function ensureClassGroupDrawerSelection(
	state: ClassesPageState,
	classGroupId: string,
): Promise<boolean> {
	if (!state.classGroupById(classGroupId)) {
		return false;
	}

	try {
		await state.loadStaffDirectory();
		return true;
	}
	catch (error) {
		if (error instanceof ApiError && (error.status === 403 || error.status === 401)) {
			return true;
		}
		throw error;
	}
}

export function queryClassGroupProfile(state: ClassesPageState) {
	return (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		empty: () => ({}),
		load: async (signal) => {
			signal.throwIfAborted();
			const id = classGroupIdFromUrl(url);
			if (id)
				await state.loadProfileTeachers(id);
			signal.throwIfAborted();
			return {};
		},
		hasItems: () => true,
		errorMessage: 'Unable to load class teachers.',
	}, request);
}
