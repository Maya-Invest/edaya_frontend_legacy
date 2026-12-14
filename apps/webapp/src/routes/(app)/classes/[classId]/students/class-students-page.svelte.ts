import type { ClassDirectory } from '../../../school/students/application/directory';
import type { DirectoryQuery } from '../../../school/students/lib/directory-page';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { readClassStudentListFilters, writeClassStudentListFilters } from '$lib/list/list-url-filters';
import { getContext, setContext } from 'svelte';
import { StudentDirectoryState } from '../../../school/students/lib/student-directory-state.svelte';
import { classStudentDetailIdFromUrl, classStudentsClassIdFromUrl } from './lib/class-students-helpers';
import { queryClassStudentsListPage } from './lib/class-students-queries';

const CLASS_STUDENTS_PAGE_STATE_KEY = Symbol('class-students-page-state');

export class ClassStudentsPageState extends StudentDirectoryState {
	declare protected readonly directory: ClassDirectory;
	private readonly exportController = new AbortController();
	readonly performRequestDocumentIssuance: ClassDirectory['issue'];
	readonly performRequestDocumentIssuanceBatch: ClassDirectory['issueBatch'];

	readonly filters: ListFiltersState<{ q: string; status: string }>;

	constructor(getUrl: () => URL, directory: ClassDirectory) {
		super(getUrl, 30, directory);
		this.performRequestDocumentIssuance = directory.issue;
		this.performRequestDocumentIssuanceBatch = directory.issueBatch;
		this.filters = new ListFiltersState(
			{
				getUrl,
				write: writeClassStudentListFilters,
				goto: directory.navigate,
				manualDisposal: true,
			},
			() => readClassStudentListFilters(getUrl()),
		);
	}

	get currentClass() {
		return this.classes.find(entry => entry.id === classStudentsClassIdFromUrl(this.getUrl()));
	}

	get selectedId() {
		return classStudentDetailIdFromUrl(this.getUrl());
	}

	protected detailClassScope() {
		const classGroupId = classStudentsClassIdFromUrl(this.getUrl());
		return classGroupId ? { classGroupId, periodId: this.directory.context.periodId || '' } : undefined;
	}

	protected requestFor(url: URL, { q, status } = readClassStudentListFilters(url)): DirectoryQuery | null {
		const classGroupId = classStudentsClassIdFromUrl(url);
		const knownStatus = (['active', 'inactive', 'graduated', 'archived'] as const).find(value => value === status);
		if (!classGroupId || (status !== 'all' && !knownStatus))
			return null;
		return { view: 'class-roster', classGroupId, q: q || undefined, status: knownStatus, sort: 'roster', periodId: this.directory.context.periodId || undefined };
	}

	async matchingMemberIds() {
		const url = this.getUrl();
		const query = this.requestFor(url, this.filters.values);
		const scope = this.scopeKey();
		const selectionKey = JSON.stringify(query);
		const signal = this.exportController.signal;
		const assertCurrent = () => {
			signal.throwIfAborted();
			const current = this.requestFor(this.getUrl(), this.filters.values);
			if (scope !== this.scopeKey() || selectionKey !== JSON.stringify(current))
				throw new DOMException('Roster changed', 'AbortError');
		};
		const result = query?.classGroupId
			? await this.directory.memberIds({ classGroupId: query.classGroupId, status: query.status, q: query.q }, signal)
			: { studentIds: [] };
		assertCurrent();
		return { key: JSON.stringify([scope, selectionKey]), studentIds: result.studentIds, assertCurrent };
	}

	override dispose() {
		this.filters.dispose();
		this.exportController.abort();
		super.dispose();
	}

	hydrateFiltersFromUrl() {
		this.filters.hydrate(readClassStudentListFilters(this.getUrl()));
	}

	queryListPage() {
		return queryClassStudentsListPage(this);
	}

	ensureDrawerSelection(studentId: string) {
		return this.ensureSelectedStudent(studentId);
	}
}

export function setClassStudentsPageState(state: ClassStudentsPageState) {
	setContext(CLASS_STUDENTS_PAGE_STATE_KEY, state);
}

export function getClassStudentsPageState() {
	return getContext<ClassStudentsPageState>(CLASS_STUDENTS_PAGE_STATE_KEY);
}
