import type { Transport } from '@maya-invest/edaya-api-client';
import type { DirectoryCache } from '../api/directory-cache';
import type { SessionKind } from '../auth/account-actor';
import type { ActionGrantsSnapshot, StaffSchoolMembership } from '../auth/types';
import { parseApiResponse, resolveApiUrl } from './http';

export interface SchoolSession {
	sessionKind: SessionKind | null;
	userId: string | null;
	schoolId: string | null;
	authUserId: string | null;
	subjectId: string | null;
	grants: ActionGrantsSnapshot | null;
}
interface SchoolTransportOptions {
	session: SchoolSession;
	origin: string;
	language: () => string;
	send: (url: string, init?: RequestInit) => Promise<Response>;
	directoryCache: Pick<DirectoryCache, 'read'>;
}

export function schoolHeaders(authSession: SchoolSession, yearId?: string, membership?: StaffSchoolMembership): Headers {
	const headers = new Headers();
	if (yearId)
		headers.set('X-Academic-Year-Id', yearId);
	const kind = membership?.kind ?? authSession.sessionKind;
	if (!kind)
		return headers;
	headers.set('X-Actor-Kind', kind);
	const actorId = membership?.actorId ?? authSession.userId;
	const schoolId = membership?.schoolId ?? authSession.schoolId;
	if (actorId)
		headers.set('X-Actor-Id', actorId);
	if (schoolId)
		headers.set('X-School-Id', schoolId);
	return headers;
}

export function createSchoolTransport(deps: SchoolTransportOptions, getYearId: () => string | undefined, membership?: StaffSchoolMembership): Transport {
	return {
		async request<T>(method: string, path: string, options?: { body?: unknown; signal?: AbortSignal }): Promise<T> {
			const { session: authSession, send: bearerFetch, directoryCache } = deps;
			const headers = schoolHeaders(authSession, getYearId(), membership);
			headers.set('Accept', 'application/json');
			headers.set('Accept-Language', deps.language() === 'en' ? 'en-US' : 'fr-FR');
			if (options?.body !== undefined) {
				headers.set('Content-Type', 'application/json');
			}

			const base = deps.origin;
			const url = resolveApiUrl(base, path);
			if (method === 'GET' && ['/core/directory/students', '/core/directory/staff', '/core/directory/teachers', '/core/directory/guardians'].includes(new URL(url).pathname)) {
				const scope = JSON.stringify([authSession.authUserId, authSession.subjectId, authSession.grants, [...headers], base]);
				return directoryCache.read<T>(scope, path, (etag) => {
					const requestHeaders = new Headers(headers);
					if (etag)
						requestHeaders.set('If-None-Match', etag);
					return bearerFetch(url, { method, headers: requestHeaders, signal: options?.signal, cache: 'no-store' });
				});
			}
			const response = await bearerFetch(url, {
				method,
				headers,
				signal: options?.signal,
				body: options?.body === undefined ? undefined : JSON.stringify(options.body),
			});

			return parseApiResponse<T>(path, response);
		},
	};
}
