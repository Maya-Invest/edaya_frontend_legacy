import type { components } from '$lib/api/schema';
import type { StaffSchoolMembership } from '$lib/auth/types';
import { createBrowserTransport } from '$lib/api/browser-transport';
import { authSession } from '$lib/auth/session.svelte';
import { createSchoolClient } from '@maya-invest/edaya-api-client';

type BrowserSchoolClient = ReturnType<typeof createSchoolClient<components['schemas']>>;

let browserSchoolClient: BrowserSchoolClient | undefined;
let getYearId: () => string | undefined = () => undefined;

export function configureBrowserSchoolClient(options: { getYearId: () => string | undefined }) {
	getYearId = options.getYearId;
	browserSchoolClient = undefined;
}

export function getBrowserSchoolClient(): BrowserSchoolClient {
	browserSchoolClient ??= createSchoolClient<components['schemas']>(createBrowserTransport(getYearId));
	return browserSchoolClient;
}

export function createMembershipSchoolClient(membership: StaffSchoolMembership): BrowserSchoolClient {
	return createSchoolClient<components['schemas']>(createBrowserTransport(() => undefined, membership));
}

/** A single route load. This instance is never shared with another navigation or mutation. */
export function routeReadClient(signal?: AbortSignal) {
	const transport = createBrowserTransport(getYearId);
	const reads = new Map<string, Promise<unknown>>();
	return createSchoolClient<components['schemas']>({
		request<T>(method: string, path: string, options?: { body?: unknown; signal?: AbortSignal }): Promise<T> {
			signal?.throwIfAborted();
			const read = () => transport.request<T>(method, path, { ...options, signal: signal ?? options?.signal });
			if (method !== 'GET' && !/\/(?:list|count|one)$/.test(path))
				return read();
			const key = JSON.stringify([method, path, options?.body, getYearId(), authSession.sessionKind, authSession.schoolId, authSession.userId, authSession.grants]);
			const pending = reads.get(key);
			if (pending)
				return pending as Promise<T>;
			const result = read();
			reads.set(key, result);
			return result;
		},
	});
}
