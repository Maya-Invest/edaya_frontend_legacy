import type { StaffSchoolMembership } from '$lib/auth/types';
import type { Transport } from '@maya-invest/edaya-api-client';
import { bearerFetch } from '$lib/auth/bearer-fetch';
import { authSession } from '$lib/auth/session.svelte';
import { apiBaseUrl } from '$lib/env/api-target';
import { lang } from '$lib/i18n';
import { get } from 'svelte/store';
import { createSchoolTransport, schoolHeaders } from '../adapters/school-transport';
import { directoryCache } from './directory-cache';

export function schoolRequestHeaders(yearId?: string, membership?: StaffSchoolMembership): Headers {
	return schoolHeaders(authSession, yearId, membership);
}

export function createBrowserTransport(getYearId: () => string | undefined, membership?: StaffSchoolMembership): Transport {
	return createSchoolTransport({
		session: authSession,
		origin: apiBaseUrl,
		language: () => get(lang),
		send: bearerFetch,
		directoryCache,
	}, getYearId, membership);
}
