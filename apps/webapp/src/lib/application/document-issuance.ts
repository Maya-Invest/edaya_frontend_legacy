import type {
	DocumentDownloadGrant,
	DocumentIssuance,
	DocumentTemplateKey,
	RequestDocumentIssuanceInput,
} from '$lib/api/documents-types';

export type IssueDocument = Omit<RequestDocumentIssuanceInput, 'requestId'> & {
	requestId?: string;
	successMessage?: string;
	openWhenReady?: boolean;
	onError?: (message: string) => void;
};

interface Retry { issuanceId: string; successMessage?: string; openWhenReady?: boolean }
interface Cancellation { issuanceId: string; reason: string; successMessage?: string }

export interface DocumentPort {
	identity: () => string;
	year: () => string | undefined;
	locale: () => 'en' | 'fr';
	nextId: () => string;
	now: () => number;
	sleep: (ms: number) => Promise<void>;
	request: (command: RequestDocumentIssuanceInput) => Promise<unknown>;
	retry: (command: { requestId: string; issuanceId: string }) => Promise<unknown>;
	decode: (response: unknown) => DocumentIssuance;
	cancel: (command: { requestId: string; issuanceId: string; reason: string }) => Promise<unknown>;
	read: (id: string) => Promise<DocumentIssuance>;
	grant: (id: string) => Promise<DocumentDownloadGrant>;
	download: (grant: DocumentDownloadGrant) => Promise<void>;
	commit: <T>(request: () => Promise<T>, current: () => boolean, successMessage?: string) => Promise<T | null>;
	invalidate: () => void;
	requestError: (error: unknown, template: DocumentTemplateKey) => string;
	downloadError: (error: unknown) => void;
	notify: (issuance: DocumentIssuance) => void;
}

function pending(issuance: DocumentIssuance) {
	return issuance.status === 'requested' || issuance.status === 'rendering';
}

export function documentService(port: DocumentPort) {
	function capture() {
		const scope = port.identity();
		return () => scope === port.identity();
	}

	async function download({ id }: { id: string }) {
		const current = capture();
		try {
			const grant = await port.grant(id);
			if (!current())
				return false;
			await port.download(grant);
			return true;
		}
		catch (error) {
			if (current())
				port.downloadError(error);
			return false;
		}
	}

	async function finish(result: unknown, current: () => boolean, open = true) {
		if (result === null || !current())
			return null;
		const issuance = port.decode(result);
		let latest = issuance;
		if (pending(latest)) {
			const started = port.now();
			latest = await port.read(issuance.id);
			while (current() && pending(latest) && port.now() - started < 45000) {
				await port.sleep(500);
				if (!current())
					return null;
				latest = await port.read(issuance.id);
			}
			if (!current())
				return null;
			if (!pending(latest))
				port.invalidate();
		}
		if (latest.status === 'ready' || latest.status === 'preview') {
			if (open)
				await download({ id: latest.id });
		}
		else {
			port.notify(latest);
		}
		return current() ? latest : null;
	}

	return {
		download,
		async issue(input: IssueDocument) {
			const current = capture();
			const payload: RequestDocumentIssuanceInput = {
				requestId: input.requestId ?? port.nextId(),
				templateKey: input.templateKey,
				sourceId: input.sourceId,
				locale: input.locale ?? port.locale(),
				academicYearId: input.academicYearId ?? port.year(),
				academicPeriodId: input.academicPeriodId,
				classSubjectId: input.classSubjectId,
				studentId: input.studentId,
				classGroupId: input.classGroupId,
				teacherId: input.teacherId,
				staffFields: input.staffFields,
			};
			const result = await port.commit(async () => {
				try {
					return await port.request(payload);
				}
				catch (error) {
					if (!current())
						throw error;
					const message = port.requestError(error, input.templateKey);
					input.onError?.(message);
					throw new Error(message);
				}
			}, current, input.successMessage);
			return finish(result, current, input.openWhenReady);
		},
		async retry(input: Retry) {
			const current = capture();
			const result = await port.commit(() => port.retry({
				requestId: port.nextId(),
				issuanceId: input.issuanceId,
			}), current, input.successMessage);
			return finish(result, current, input.openWhenReady);
		},
		async cancel(input: Cancellation) {
			const current = capture();
			const result = await port.commit(() => port.cancel({
				requestId: port.nextId(),
				issuanceId: input.issuanceId,
				reason: input.reason.trim(),
			}), current, input.successMessage);
			return result !== null && current();
		},
	};
}

export type DocumentActions = ReturnType<typeof documentService>;
