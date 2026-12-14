import type { StudentListFilters } from '$lib/list/list-url-filters';
import type { StudentDirectory } from './application/directory';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { readStudentListFilters, writeStudentListFilters } from '$lib/list/list-url-filters';
import { getContext, setContext } from 'svelte';
import { schoolDirectoryQuery } from './lib/directory-page';
import { StudentDirectoryState } from './lib/student-directory-state.svelte';
import { ensureStudentDrawerSelection, querySchoolStudentsPage } from './lib/students-queries';

export type { StudentPhotoSubmission } from './lib/student-detail-host';

export const SCHOOL_STUDENTS_PAGE_SIZE = 25;
const STUDENTS_PAGE_STATE_KEY = Symbol('students-page-state');

export class StudentsPageState extends StudentDirectoryState {
	readonly filters: ListFiltersState<StudentListFilters>;

	constructor(getUrl: () => URL, directory: StudentDirectory) {
		super(getUrl, SCHOOL_STUDENTS_PAGE_SIZE, directory);
		this.filters = new ListFiltersState(
			{
				getUrl,
				write: writeStudentListFilters,
				goto: directory.navigate,
				manualDisposal: true,
			},
			() => readStudentListFilters(getUrl()),
		);
	}

	override dispose() {
		this.filters.dispose();
		super.dispose();
	}

	get selectedId() {
		return schoolStudentDetailIdFromUrl(this.getUrl());
	}

	protected requestFor(url: URL) {
		return schoolDirectoryQuery(readStudentListFilters(url), this.directory.context.periodId);
	}

	hydrateFiltersFromUrl() {
		this.filters.hydrate(readStudentListFilters(this.getUrl()));
	}

	queryListPage() {
		return querySchoolStudentsPage(this);
	}

	ensureDrawerSelection(studentId: string) {
		return ensureStudentDrawerSelection(this, studentId);
	}
}

export function setStudentsPageState(state: StudentsPageState) {
	setContext(STUDENTS_PAGE_STATE_KEY, state);
}

export function getStudentsPageState() {
	return getContext<StudentsPageState>(STUDENTS_PAGE_STATE_KEY);
}

export function schoolStudentDetailIdFromUrl(url: URL): string | undefined {
	const match = url.pathname.match(/\/school\/students\/([^/]+)/);
	return match?.[1];
}
