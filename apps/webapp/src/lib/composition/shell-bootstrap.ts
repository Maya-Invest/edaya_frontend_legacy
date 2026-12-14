import { academicContext } from '$lib/academic/context.svelte';
import { configureBrowserSchoolClient, getBrowserSchoolClient } from '$lib/api/school-client';
import { fetchAcademicContext, refreshClassCatalog } from '$lib/api/shell-data';
import { createShellBootstrap } from '$lib/application/shell-bootstrap';
import { resetBootstrapSession } from '$lib/auth/bootstrap';
import { authSession } from '$lib/auth/session.svelte';
import { pageQueryStatus } from '$lib/queries/page-query-status.svelte';
import { getAppShellData } from '$lib/queries/shell.queries';
import { navigationStep } from '@edaya/web-auth/performance';

import { ApiError } from '@maya-invest/edaya-api-client';

export const { bootstrapAppShell, ensureAcademicReady, invalidateAppShellBootstrapCache, refreshClasses, resetAppShellBootstrap } = createShellBootstrap({
	get authSession() { return authSession; },
	get academicContext() { return academicContext; },
	configure: options => configureBrowserSchoolClient(options),
	refreshClassCatalog: (...args) => refreshClassCatalog(getBrowserSchoolClient(), ...args),
	fetchAcademicContext: id => fetchAcademicContext(getBrowserSchoolClient(), id),
	getAppShellData: (...args) => getAppShellData(...args),
	resetSession: () => resetBootstrapSession(),
	resetQueries: () => pageQueryStatus.reset(),
	step: navigationStep,
	wait: delay => new Promise(resolve => setTimeout(resolve, delay)),
	offline: () => typeof navigator !== 'undefined' && navigator.onLine === false,
	status: error => error instanceof ApiError ? error.status : undefined,
});
