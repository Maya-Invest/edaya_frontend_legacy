import type {
	DocumentIssuance,
	DocumentStaffFields,
	DocumentTemplateKey,
	RequestDocumentIssuanceBatchItem,
	RequestDocumentIssuanceInput,
} from '$lib/api/documents-types';
import { academicContext } from '$lib/academic/context.svelte';
import { documentCommand } from '$lib/adapters/documents-client';
import { grantDocumentBundleDownload, grantDocumentDownload, loadDocumentIssuance } from '$lib/api/documents-data';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { documentService } from '$lib/application/document-issuance';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { openDocumentDownload, openDocumentDownloads } from '$lib/documents/open-download';
import { documentRequestErrorMessage } from '$lib/documents/request-error';
import { entityVersions } from '$lib/entity-versions.svelte';
import { lang, t } from '$lib/i18n';
import { toast } from '$lib/toast.svelte';
import { get } from 'svelte/store';

const DOCUMENT_VERSION_KEYS = ['documents'] as const;

function requestLocale() {
	return get(lang);
}

function sleep(ms: number) {
	return new Promise<void>(resolve => setTimeout(resolve, ms));
}

function unwrapIssuance(result: unknown): DocumentIssuance {
	if (result && typeof result === 'object' && 'id' in result && 'status' in result) {
		return result as DocumentIssuance;
	}
	if (result && typeof result === 'object' && 'issuance' in result) {
		return (result as { issuance: DocumentIssuance }).issuance;
	}
	throw new Error('Document issuance response was empty');
}

export const documents = documentService({
	identity: schoolScopeIdentity,
	year: () => academicContext.yearId || undefined,
	locale: requestLocale,
	nextId: () => crypto.randomUUID(),
	now: Date.now,
	sleep,
	request: input => documentCommand(getBrowserSchoolClient(), 'requestDocumentIssuance', 'request-document-issuance', input),
	retry: input => documentCommand(getBrowserSchoolClient(), 'retryDocumentIssuance', 'retry-document-issuance', input),
	cancel: input => documentCommand(getBrowserSchoolClient(), 'voidDocumentIssuance', 'void-document-issuance', input),
	decode: unwrapIssuance,
	read: id => loadDocumentIssuance(getBrowserSchoolClient(), id),
	grant: id => grantDocumentDownload(getBrowserSchoolClient(), id),
	download: openDocumentDownload,
	commit: (request, current, successMessage) => runMutation(request, { current, successMessage, versionKeys: [...DOCUMENT_VERSION_KEYS] }),
	invalidate: () => entityVersions.bump('documents'),
	requestError: (error, template) => documentRequestErrorMessage(error, template, get(t)),
	downloadError: error => toast.error(error instanceof Error ? error.message : get(t)('documents.downloadFailed')),
	notify(settled) {
		if (settled.status === 'failed') {
			toast.error(get(t)('documents.toastFailed', { code: settled.failureCode ?? settled.status }));
			return;
		}
		const message = settled.status === 'superseded' || settled.status === 'voided'
			? get(t)(`documents.status.${settled.status}`)
			: get(t)('documents.toastRendering');
		toast.info(message);
	},
});

export const requestDocumentIssuanceMutation = documents.issue;
export const retryDocumentIssuanceMutation = documents.retry;
export const voidDocumentIssuanceMutation = documents.cancel;
export const downloadDocumentMutation = documents.download;

export async function requestDocumentIssuanceBatchMutation(input: {
	templateKey: DocumentTemplateKey;
	items: RequestDocumentIssuanceBatchItem[];
	locale?: RequestDocumentIssuanceInput['locale'];
	academicYearId?: string;
	successMessage?: string;
}): Promise<{ items: Array<{ sourceId: string; status: string; issuanceId?: string; failureCode?: string }> } | null> {
	const client = getBrowserSchoolClient();
	const result = await runMutation(
		() => documentCommand(client, 'requestDocumentIssuanceBatch', 'request-document-issuance-batch', {
			requestId: crypto.randomUUID(),
			templateKey: input.templateKey,
			locale: input.locale ?? requestLocale(),
			academicYearId: input.academicYearId ?? (academicContext.yearId || undefined),
			items: input.items,
		}),
		{
			successMessage: input.successMessage,
			versionKeys: [...DOCUMENT_VERSION_KEYS],
		},
	);
	return result as { items: Array<{ sourceId: string; status: string; issuanceId?: string; failureCode?: string }> } | null;
}

export async function downloadDocumentBundleMutation(input: { issuanceIds: string[] }): Promise<boolean> {
	const client = getBrowserSchoolClient();
	try {
		const grants = await grantDocumentBundleDownload(client, input.issuanceIds);
		await openDocumentDownloads(grants);
		return grants.length > 0;
	}
	catch (error) {
		toast.error(error instanceof Error ? error.message : get(t)('documents.downloadFailed'));
		return false;
	}
}

export async function requestConvocationMutation(input: {
	studentId: string;
	staffFields: DocumentStaffFields;
	successMessage?: string;
}): Promise<DocumentIssuance | null> {
	return requestDocumentIssuanceMutation({
		templateKey: 'convocation.v1',
		sourceId: input.studentId,
		studentId: input.studentId,
		staffFields: input.staffFields,
		successMessage: input.successMessage,
	});
}
