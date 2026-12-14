import type { DocumentStaffFields, DocumentTemplateKey } from '$lib/api/documents-types';
import type { StudentDocumentData, StudentDocuments } from '../../../application/documents';
import type { StudentDetailHost } from '../../../lib/student-detail-host';
import type { PageQueryRequest } from '../../../lib/student-page-status';
import type { AnnualReportCardState } from '../../annual-report-card-state.svelte';
import { STUDENT_GENERATE_TEMPLATE_KEYS } from '$lib/api/documents-types';
import { studentDetailIdFromPathname } from '$lib/api/student-detail-url';
import { VersionedRouteQuery } from '$lib/navigation/versioned-route-query';
import { getContext, setContext } from 'svelte';
import { resolveStudentPageLoad } from '../../../lib/student-page-status';

const STUDENT_DOCUMENTS_TAB_KEY = Symbol('student-documents-tab');

export type StudentDocumentsTabSlice = StudentDocumentData;
export type StudentDocumentsTabSeed = Partial<Omit<StudentDocumentsTabSlice, 'studentId'>>;

function emptySlice(studentId: string): StudentDocumentsTabSlice {
	return { studentId, issuances: [], templates: [], enrollments: [], currency: '' };
}

export class StudentDocumentsTabState {
	private readonly versionedQuery: VersionedRouteQuery;
	private generation = 0;
	private scope = $state('');
	invalidateIfStale = () => this.versionedQuery.invalidateIfStale();

	slice = $state<StudentDocumentsTabSlice | null>(null);
	readonly performVoidDocumentIssuance;
	readonly performRequestDocumentIssuance;
	readonly performRetryDocumentIssuance;
	readonly performDownloadDocument;

	constructor(
		private readonly getPage: () => StudentDetailHost,
		readonly annual: AnnualReportCardState,
		private readonly service: StudentDocuments & { versions: ConstructorParameters<typeof VersionedRouteQuery>[0] },
	) {
		this.versionedQuery = new VersionedRouteQuery(service.versions);
		this.performVoidDocumentIssuance = service.actions.cancel;
		this.performRequestDocumentIssuance = service.actions.issue;
		this.performRetryDocumentIssuance = service.actions.retry;
		this.performDownloadDocument = service.actions.download;
	}

	clear() {
		this.generation++;
		this.versionedQuery.clear();
		this.annual.clear();
		this.slice = null;
	}

	seed(studentId: string, data: StudentDocumentsTabSeed) {
		const previous = this.forStudent(studentId) ?? emptySlice(studentId);
		this.scope = this.service.identity();
		this.slice = { ...previous, ...data, studentId };
	}

	private forStudent(studentId: string) {
		return this.scope === this.service.identity() && this.slice?.studentId === studentId ? this.slice : null;
	}

	issuancesFor(studentId: string) {
		return this.forStudent(studentId)?.issuances ?? [];
	}

	templatesFor(studentId: string) {
		return this.forStudent(studentId)?.templates ?? [];
	}

	enrollmentsFor(studentId: string) {
		return this.forStudent(studentId)?.enrollments ?? [];
	}

	currencyFor(studentId: string) {
		return this.forStudent(studentId)?.currency ?? '';
	}

	generateTemplatesFor(studentId: string) {
		return this.templatesFor(studentId).filter(template =>
			STUDENT_GENERATE_TEMPLATE_KEYS.includes(template.templateKey),
		);
	}

	canIssue(studentId: string, key: DocumentTemplateKey, classId = this.getPage().findStudent(studentId)?.classId) {
		return this.service.canIssue(studentId, key, classId);
	}

	resolveSourceId(studentId: string, templateKey: DocumentTemplateKey) {
		return this.service.source(studentId, templateKey, this.forStudent(studentId), this.getPage().findStudent(studentId)?.enrollmentId);
	}

	query() {
		return this.versionedQuery.track((url: URL, request?: PageQueryRequest) => resolveStudentPageLoad(url, {
			empty: () => ({}),
			load: async (signal) => {
				const requestId = ++this.generation;
				const scope = this.service.identity();
				const studentId = studentDetailIdFromPathname(url.pathname);
				if (!studentId)
					return {};
				const data = await this.service.load(studentId, this.getPage().findStudent(studentId)?.classId, signal);
				if (!data || signal.aborted || requestId !== this.generation || scope !== this.service.identity())
					return {};
				this.seed(studentId, data);
				await this.annual.refresh(studentId, signal);
				return {};
			},
			hasItems: () => true,
		}, request));
	}
}

export function setStudentDocumentsTabState(state: StudentDocumentsTabState) {
	setContext(STUDENT_DOCUMENTS_TAB_KEY, state);
}

export function getStudentDocumentsTabState() {
	return getContext<StudentDocumentsTabState>(STUDENT_DOCUMENTS_TAB_KEY);
}

export type { DocumentStaffFields };
