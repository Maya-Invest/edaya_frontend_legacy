import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import { runRouteMutation } from '$lib/api/mutations/route-mutation';

export interface StudentRouteMutationOptions<T> {
	request: () => Promise<T>;
	/** Ignore UI effects once a different actor or route owns this operation. */
	current?: () => boolean;
	apply?: () => void;
	rollback?: () => void;
	errorMessage?: string;
	onRequestError?: (message: string) => void;
	successMessage?: string;
	onSuccess?: (result: T) => void | Promise<void>;
	versionKeys?: EntityVersionKey[];
}

export function runStudentRouteMutation<T>(
	options: StudentRouteMutationOptions<T>,
): Promise<T | null> {
	return runRouteMutation({
		...options,
		versionKeys: options.versionKeys ?? ['students'],
	});
}
