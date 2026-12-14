import type { PageQueryRequest } from './student-page-status';
import { studentDetailIdFromPathname } from '$lib/api/student-detail-url';
import { mergeById } from '$lib/detail-data/seed-policies';
import { resolveStudentPageLoad } from './student-page-status';

export interface HistoryScope {
	identity: () => string;
	denied: (error: unknown) => boolean;
}

interface Selection { studentId: string; subject?: string }
interface HistoryPage { items: { id: string }[]; nextCursor: string | null }

export class StudentHistoryState<P extends HistoryPage> {
	page = $state.raw<P | null>(null);
	selection = $state.raw<Selection | null>(null);
	loadingMore = $state(false);
	moreError = $state<'error' | 'denied' | null>(null);
	private controller?: AbortController;
	private generation?: string;
	private requestVersion = 0;

	constructor(
		private readonly scope: HistoryScope,
		private readonly read: (selection: Selection, cursor: string | undefined, signal: AbortSignal) => Promise<P>,
		private readonly subjectFromUrl?: (url: URL) => string | undefined,
	) {}

	cancelMore() {
		this.controller?.abort();
		this.controller = undefined;
		this.loadingMore = false;
	}

	clear() {
		this.requestVersion++;
		this.cancelMore();
		this.selection = null;
		this.page = null;
		this.moreError = null;
	}

	query() {
		return (url: URL, request?: PageQueryRequest) => resolveStudentPageLoad(url, {
			empty: () => ({}),
			load: async (signal) => {
				const studentId = studentDetailIdFromPathname(url.pathname);
				const generation = this.scope.identity();
				if (!studentId || studentId !== this.selection?.studentId || this.generation !== generation || this.subjectFromUrl?.(url) !== this.selection?.subject) {
					this.clear();
				}
				else {
					this.requestVersion++;
					this.cancelMore();
					this.moreError = null;
				}
				if (!studentId)
					return {};
				const selection = { studentId, subject: this.subjectFromUrl?.(url) };
				const version = this.requestVersion;
				const page = await this.read(selection, undefined, signal);
				signal.throwIfAborted();
				if (version === this.requestVersion && this.scope.identity() === generation) {
					this.selection = selection;
					this.generation = generation;
					this.page = page;
				}
				return {};
			},
			hasItems: () => true,
		}, request);
	}

	async loadMore() {
		const previous = this.page;
		const selection = this.selection;
		if (!previous?.nextCursor || !selection || this.loadingMore || this.generation !== this.scope.identity())
			return;
		const controller = new AbortController();
		this.controller = controller;
		this.loadingMore = true;
		this.moreError = null;
		try {
			const page = await this.read(selection, previous.nextCursor, controller.signal);
			if (controller.signal.aborted || previous !== this.page || this.generation !== this.scope.identity())
				return;
			this.page = { ...page, items: mergeById(previous.items, page.items) };
		}
		catch (error) {
			if (controller.signal.aborted || previous !== this.page || this.generation !== this.scope.identity())
				return;
			if (this.scope.denied(error)) {
				this.clear();
				this.moreError = 'denied';
			}
			else {
				this.moreError = 'error';
			}
		}
		finally {
			if (controller === this.controller) {
				this.controller = undefined;
				this.loadingMore = false;
			}
		}
	}
}
