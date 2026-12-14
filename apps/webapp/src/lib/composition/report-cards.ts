import type { ReportActions, ReportCommands } from '$lib/application/report-cards';
import { requestDocumentIssuanceMutation } from '$lib/api/mutations/documents.mutations';
import { writeHomeroomReportCommentMutation, writeReportSectionCommentsMutation } from '$lib/api/mutations/student-ops.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { nowIso } from '$lib/date/format';
import { schoolScopeIdentity } from './school-scope';

export function reportActions(): ReportActions & ReportCommands {
	return {
		identity: schoolScopeIdentity,
		now: nowIso,
		nextId: () => crypto.randomUUID(),
		generate: input => getBrowserSchoolClient().commands.generateReportCardResult(input),
		publish: input => getBrowserSchoolClient().commands.publishReportCardResult(input),
		issue: requestDocumentIssuanceMutation,
		writeSections: writeReportSectionCommentsMutation,
		writeHomeroom: writeHomeroomReportCommentMutation,
	};
}
