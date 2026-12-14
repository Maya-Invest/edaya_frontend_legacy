import type { components } from '$lib/api/schema';

type Schema = components['schemas'];
type Command<Name extends keyof Schema> = (input: Schema[Name]) => Promise<unknown>;
export type Decision = 'approve' | 'reject' | 'publish' | 'withdraw';
export interface CorrectionCommands {
	retryDocumentIssuance: Command<'RetryDocumentIssuanceCommand'>;
	publishReportCommentCorrection: Command<'PublishReportCommentCorrectionCommand'>;
	withdrawAssessmentMarksCorrection: Command<'WithdrawAssessmentMarksCorrectionCommand'>;
	approveAssessmentMarksCorrection: Command<'ApproveAssessmentMarksCorrectionCommand'>;
	rejectAssessmentMarksCorrection: Command<'RejectAssessmentMarksCorrectionCommand'>;
	withdrawTeacherCorrection: Command<'WithdrawTeacherCorrectionCommand'>;
	approveTeacherCorrection: Command<'ApproveTeacherCorrectionCommand'>;
	rejectTeacherCorrection: Command<'RejectTeacherCorrectionCommand'>;
}

export interface CorrectionPorts {
	list: (query: Schema['ListTeacherCorrectionsQuery']) => Promise<Schema['TeacherCorrectionsResponse']>;
	get: (query: Schema['GetTeacherCorrectionQuery']) => Promise<Schema['TeacherCorrectionDetailResponse']>;
	commands: () => CorrectionCommands;
	id: () => string;
}

export function createCorrections(ports: CorrectionPorts) {
	return {
		list: ports.list,
		get: ports.get,
		retry: (issuanceId: string) => ports.commands().retryDocumentIssuance({ requestId: ports.id(), issuanceId }),
		async decide(correction: Pick<Schema['TeacherCorrectionDetailResponse']['correction'], 'id' | 'version' | 'workflow'>, decision: Decision, reason: string, confirmed: boolean) {
			const commands = ports.commands();
			const input = { requestId: ports.id(), correctionId: correction.id, expectedVersion: correction.version };
			if (decision === 'publish') {
				await commands.publishReportCommentCorrection({ ...input, confirmConsequences: confirmed });
			}
			else if (correction.workflow === 'grades') {
				if (decision === 'withdraw')
					await commands.withdrawAssessmentMarksCorrection(input);
				else if (decision === 'approve')
					await commands.approveAssessmentMarksCorrection(input);
				else await commands.rejectAssessmentMarksCorrection({ ...input, reason: reason.trim() });
			}
			else if (decision === 'withdraw') {
				await commands.withdrawTeacherCorrection({ ...input, confirmConsequences: confirmed });
			}
			else if (decision === 'approve') {
				await commands.approveTeacherCorrection({ ...input, confirmConsequences: confirmed });
			}
			else {
				await commands.rejectTeacherCorrection({ ...input, reason: reason.trim(), confirmConsequences: false });
			}
			return true;
		},
	};
}
