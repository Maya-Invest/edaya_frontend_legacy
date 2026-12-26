import type { DocumentIssuance, DocumentTemplateCatalogItem, DocumentTemplateKey } from '$lib/api/documents-types';
import type { AccountStatement, StudentFinanceSummary, StudentInvoice } from '$lib/api/finance-types';
import type { DocumentActions } from '$lib/application/document-issuance';
import type { PermissionCode } from '$lib/auth/types';
import type { StudentEnrollmentHistoryItem } from '$lib/types/school';
import { studentYearAccountSourceId } from '$lib/api/documents-source-ids';
import { CONVOCATION_TEMPLATE } from '$lib/api/documents-types';

export interface StudentDocumentData {
	studentId: string;
	issuances: DocumentIssuance[];
	templates: DocumentTemplateCatalogItem[];
	enrollments: StudentEnrollmentHistoryItem[];
	currency: string;
}

interface Scope { studentId: string; classId?: string }
interface StudentYear { studentId: string; academicYearId: string }

export interface StudentDocumentPort {
	identity: () => string;
	context: () => { yearId: string | null; schoolId: string | null };
	allowed: (permission: PermissionCode, scope: Scope) => boolean;
	any: (permissions: PermissionCode[], scope: Scope) => boolean;
	issuances: (query: StudentYear) => Promise<DocumentIssuance[]>;
	templates: () => Promise<DocumentTemplateCatalogItem[]>;
	enrollments: (studentId: string) => Promise<StudentEnrollmentHistoryItem[]>;
	summary: (query: StudentYear) => Promise<StudentFinanceSummary | null>;
	charges: (query: StudentYear & { currency: string }) => Promise<StudentInvoice[]>;
	statement: (query: StudentYear) => Promise<AccountStatement | null>;
}

export function studentDocuments(port: StudentDocumentPort, actions: DocumentActions) {
	function canIssue(studentId: string, key: DocumentTemplateKey, classId?: string) {
		const scope = { studentId, classId };
		switch (key) {
			case 'report-card.v1':
			case 'annual-report-card.v1': return port.allowed('REPORT_CARD_EXPORT', scope);
			case 'annual-transcript.v1': return port.allowed('REPORT_CARD_READ', scope);
			case 'invoice.v1':
			case 'receipt.v1':
			case 'settlement-quittance.v1':
			case 'payment-reminder.v1': return port.allowed('PAYMENT_READ', scope);
			case 'account-statement.v1': return port.allowed('FINANCIAL_REPORT_READ', scope);
			case 'class-roster.v1': return port.allowed('CLASS_READ', scope);
			case 'class-timetable.v1':
			case 'teacher-timetable.v1': return port.allowed('TIMETABLE_READ', scope);
			case 'logbook.v1': return port.allowed('CLASS_LOGBOOK_READ', scope);
			case 'attendance-sheet.v1': return port.allowed('ATTENDANCE_READ', scope);
			case 'incident-report.v1': return port.allowed('DISCIPLINE_READ', scope);
			default: return port.any(['STUDENT_READ', 'STUDENT_MANAGE', 'ENROLLMENT_READ'], scope);
		}
	}

	function source(studentId: string, templateKey: DocumentTemplateKey, data: StudentDocumentData | null, enrollmentId?: string): string | null {
		const { schoolId, yearId } = port.context();
		const enrollments = (data?.enrollments ?? []).filter(row => row.academicYearId === yearId);
		const active = enrollments.find(entry => entry.status === 'active');
		const withdrawn = enrollments.find(entry => entry.status === 'closed' && entry.endReason === 'withdrawn');
		switch (templateKey) {
			case 'schooling-certificate.v1':
			case 'enrollment-record.v1':
				return active?.id ?? null;
			case 'withdrawal-certificate.v1':
				return withdrawn?.id || null;
			case 'invoice.v1':
			case 'account-statement.v1':
			case 'payment-reminder.v1':
				if (!schoolId || !yearId || !data?.currency) {
					return null;
				}
				return studentYearAccountSourceId({
					schoolId,
					studentId,
					academicYearId: yearId,
					currency: data.currency,
				});
			case 'student-id-card.v1':
			case CONVOCATION_TEMPLATE:
				return studentId;
			case 'annual-report-card.v1':
				return null; // Annual selection owns the validated report result ID.
			case 'annual-transcript.v1':
			case 'report-card.v1':
			case 'receipt.v1':
			case 'settlement-quittance.v1':
			case 'logbook.v1':
			case 'class-timetable.v1':
			case 'teacher-timetable.v1':
			case 'class-roster.v1':
			case 'attendance-sheet.v1':
			case 'incident-report.v1':
				return enrollmentId || studentId;
			default:
				return studentId;
		}
	}

	async function load(studentId: string, classId: string | undefined, signal: AbortSignal) {
		const { yearId } = port.context();
		if (!yearId)
			return null;
		const query = { studentId, academicYearId: yearId };
		const [issuances, templates, enrollments, summary] = await Promise.all([
			port.issuances(query),
			port.templates(),
			port.allowed('ENROLLMENT_READ', { studentId, classId }) ? port.enrollments(studentId) : [],
			port.summary(query),
		]);
		signal.throwIfAborted();
		return { studentId, issuances, templates, enrollments, currency: summary?.currency ?? '' };
	}

	async function finance(studentId: string, signal: AbortSignal) {
		const { yearId } = port.context();
		if (!yearId)
			return null;
		const query = { studentId, academicYearId: yearId };
		const scope = port.identity();
		const [summary, statement] = await Promise.all([port.summary(query), port.statement(query)]);
		signal.throwIfAborted();
		if (scope !== port.identity())
			return null;
		if (!summary)
			return { summary: null, statement: null, charges: null };
		// The ledger account only exists after the first payment. Assigned fees already exist.
		const charges = statement?.charges ?? (summary.currency && !summary.accountId
			? await port.charges({ ...query, currency: summary.currency })
			: []);
		signal.throwIfAborted();
		return scope === port.identity() ? { summary, statement, charges } : null;
	}

	return { identity: () => port.identity(), actions, load, finance, source, canIssue };
}

export type StudentDocuments = ReturnType<typeof studentDocuments>;
