import { academicContext } from '$lib/academic/context.svelte';
import { loadDocumentIssuances, loadDocumentTemplates } from '$lib/api/documents-data';
import { loadStudentAccountStatement, loadStudentFinanceSummary, loadStudentInvoices } from '$lib/api/finance-data';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadStudentEnrollmentHistory } from '$lib/api/student-drawer-data';
import { authSession } from '$lib/auth/session.svelte';
import { documents } from '$lib/composition/document-issuance';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { hasAnyPermission, hasPermission } from '$lib/permissions';
import { studentDocuments } from '../application/documents';

export function createStudentDocuments() {
	return {
		versions: new RouteVersionSnapshot(['documents', 'students']),
		financeVersions: new RouteVersionSnapshot(['students', 'billing', 'payments', 'fees']),
		...studentDocuments({
			identity: schoolScopeIdentity,
			context: () => ({ yearId: academicContext.yearId, schoolId: authSession.schoolId }),
			allowed: hasPermission,
			any: hasAnyPermission,
			issuances: query => loadDocumentIssuances(getBrowserSchoolClient(), query),
			templates: () => loadDocumentTemplates(getBrowserSchoolClient()),
			enrollments: studentId => loadStudentEnrollmentHistory(getBrowserSchoolClient(), studentId),
			summary: query => loadStudentFinanceSummary(getBrowserSchoolClient(), query),
			charges: query => loadStudentInvoices(getBrowserSchoolClient(), query),
			statement: query => loadStudentAccountStatement(getBrowserSchoolClient(), query),
		}, documents),
	};
}
