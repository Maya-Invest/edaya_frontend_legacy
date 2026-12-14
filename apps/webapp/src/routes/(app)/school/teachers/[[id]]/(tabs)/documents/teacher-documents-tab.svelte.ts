import type { DocumentIssuance, DocumentTemplateCatalogItem, DocumentTemplateKey } from '$lib/api/documents-types';
import type { TeacherDirectory } from '../../../application/directory';
import type { PageQueryRequest } from '../../../lib/teacher-page-status';
import type { TeachersPageState } from '../../../teachers-page.svelte';
import { entityVersions } from '$lib/entity-versions.svelte';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { VersionedRouteQuery } from '$lib/navigation/versioned-route-query';
import { getContext, setContext } from 'svelte';
import { resolveTeacherPageLoad } from '../../../lib/teacher-page-status';
import { teacherDetailIdFromUrl } from '../../../lib/teacher-selectors';

const TEACHER_DOCUMENTS_TAB_KEY = Symbol('teacher-documents-tab');
const TEACHER_GENERATE_TEMPLATE_KEYS: readonly DocumentTemplateKey[] = ['teacher-timetable.v1'];

export interface TeacherDocumentsTabSlice {
	teacherId: string;
	issuances: DocumentIssuance[];
	templates: DocumentTemplateCatalogItem[];
}

export class TeacherDocumentsTabState {
	private readonly versionedQuery = new VersionedRouteQuery(new RouteVersionSnapshot(['documents', 'teachers']));
	invalidateIfStale = () => this.versionedQuery.invalidateIfStale();

	performRetryDocumentIssuance = (...args: Parameters<TeacherDirectory['documents']['retry']>) => this.getPage().directory.documents.retry(...args);

	performDownloadDocument = (...args: Parameters<TeacherDirectory['documents']['download']>) => this.getPage().directory.documents.download(...args);

	generationError = $state<string | null>(null);

	performRequestDocumentIssuance = async (input: Parameters<TeacherDirectory['documents']['request']>[0]) => {
		this.generationError = null;
		return this.getPage().directory.documents.request({
			...input,
			onError: (message) => { this.generationError = message; },
		});
	};

	performVoidDocumentIssuance = (...args: Parameters<TeacherDirectory['documents']['cancel']>) => this.getPage().directory.documents.cancel(...args);

	slice = $state<TeacherDocumentsTabSlice | null>(null);
	documentsVersion = $state(entityVersions.documents);

	constructor(private readonly getPage: () => TeachersPageState) {}

	clear() {
		this.generationError = null;
		this.versionedQuery.clear();
		this.slice = null;
	}

	issuancesFor(teacherId: string): DocumentIssuance[] {
		return this.slice?.teacherId === teacherId ? this.slice.issuances : [];
	}

	templatesFor(teacherId: string): DocumentTemplateCatalogItem[] {
		return this.slice?.teacherId === teacherId ? this.slice.templates : [];
	}

	generateTemplatesFor(teacherId: string): DocumentTemplateCatalogItem[] {
		return this.templatesFor(teacherId).filter(template =>
			TEACHER_GENERATE_TEMPLATE_KEYS.includes(template.templateKey),
		);
	}

	query() {
		return this.versionedQuery.track((url: URL, request?: PageQueryRequest) => resolveTeacherPageLoad(url, {
			empty: () => ({}),
			load: async (signal) => {
				this.documentsVersion = entityVersions.documents;
				const teacherId = teacherDetailIdFromUrl(url);
				const page = this.getPage();
				const academicYearId = page.directory.year();
				if (!teacherId || !academicYearId) {
					return {};
				}
				const identity = page.directory.identity();
				const [issuances, templates] = await page.directory.documents.list(teacherId, academicYearId);
				signal.throwIfAborted();
				if (identity !== page.directory.identity())
					return {};
				this.slice = { teacherId, issuances, templates };
				return {};
			},
			hasItems: () => true,
			errorMessage: 'Unable to load teacher documents.',
		}, request));
	}
}

export function setTeacherDocumentsTabState(state: TeacherDocumentsTabState) {
	setContext(TEACHER_DOCUMENTS_TAB_KEY, state);
}

export function getTeacherDocumentsTabState() {
	return getContext<TeacherDocumentsTabState>(TEACHER_DOCUMENTS_TAB_KEY);
}
