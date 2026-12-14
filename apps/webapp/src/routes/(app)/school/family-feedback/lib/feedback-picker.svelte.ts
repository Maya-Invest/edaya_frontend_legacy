import type { StaffFeedbackClassGroupOption, StaffFeedbackOptions, StaffFeedbackTemplateOption } from '$lib/api/family-feedback-types';
import type { FamilyFeedbackPageState } from '../family-feedback-page.svelte';

type OptionsSource = Pick<FamilyFeedbackPageState, 'options' | 'optionScope' | 'readOptions' | 'handleOptionsDenial'>;

export class FeedbackPickerState {
	query = $state('');
	status = $state<'ready' | 'loading' | 'error'>('ready');
	private result = $state<StaffFeedbackOptions>();
	private request?: AbortController;
	private cancelTimer?: () => void;

	constructor(
		private readonly feedback: OptionsSource,
		private readonly schedule: (run: () => void, delay: number) => () => void,
	) {}

	get templates(): StaffFeedbackTemplateOption[] {
		return this.result?.templates ?? this.feedback.options?.templates ?? [];
	}

	get classGroups(): StaffFeedbackClassGroupOption[] {
		return this.result?.classGroups ?? this.feedback.options?.classGroups ?? [];
	}

	cancel() {
		this.cancelTimer?.();
		this.cancelTimer = undefined;
		this.request?.abort();
	}

	search(text: string) {
		this.cancel();
		this.query = text;
		const trimmed = text.trim();
		if (!trimmed) {
			this.result = undefined;
			this.status = 'ready';
			return;
		}
		this.status = 'loading';
		this.cancelTimer = this.schedule(() => void this.fetchOptions(), 200);
	}

	retry() {
		return this.fetchOptions();
	}

	private async fetchOptions() {
		this.cancel();
		const controller = new AbortController();
		this.request = controller;
		const scope = this.feedback.optionScope;
		this.status = 'loading';
		try {
			const page = await this.feedback.readOptions(controller.signal, this.query.trim() || undefined);
			if (controller.signal.aborted || scope !== this.feedback.optionScope) {
				return;
			}
			this.result = page;
			this.status = 'ready';
		}
		catch (error) {
			if (!controller.signal.aborted && scope === this.feedback.optionScope && !this.feedback.handleOptionsDenial(error)) {
				this.status = 'error';
			}
		}
	}
}
