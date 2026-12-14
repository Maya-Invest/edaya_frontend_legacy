import type { MutationOptions } from '$lib/api/mutations/execute-mutation';
import type { FeedbackCommit } from '$lib/application/family-feedback';
import { familyFeedbackErrorKey } from '$lib/family-feedback/errors';
import { ApiError } from '@maya-invest/edaya-api-client';

export function feedbackCommit(
	run: <T>(options: MutationOptions<T>) => Promise<T | null>,
	translate: (key: string) => string,
): FeedbackCommit {
	return options => run({
		...options,
		request: async () => {
			try {
				return await options.request();
			}
			catch (error) {
				// Refresh once for review. Replaying a command may notify families twice.
				if (options.current() && error instanceof ApiError && error.status === 409)
					await options.onConflict?.().catch(() => {});
				const key = familyFeedbackErrorKey(error);
				throw key ? new Error(translate(key)) : error;
			}
		},
		versionKeys: ['familyFeedback'],
	});
}
