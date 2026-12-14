import type { QuickLoginPort } from './teacher-quick-login-state.svelte';
import { dev } from '$app/environment';
import { academicContext } from '$lib/academic/context.svelte';
import { createBrowserTransport } from '$lib/api/browser-transport';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authRequest } from '$lib/auth/client';

import { isLocalDevApi } from '$lib/env/app-env';

export function quickLogin(): QuickLoginPort {
	const transport = createBrowserTransport(() => academicContext.yearId || undefined);
	return {
		scope: () => academicContext.scopeGeneration,
		hidden: () => document.hidden,
		now: () => Date.now(),
		schedule(callback, delay) {
			const timer = setTimeout(callback, delay);
			return () => clearTimeout(timer);
		},
		id: () => crypto.randomUUID(),
		options: teacherId => getBrowserSchoolClient().authorization.teacherQuickCodeOptions({ teacherId }),
		issue: (teacherId, input) => getBrowserSchoolClient().authorization.issueTeacherQuickCode({ teacherId }, input),
		...(dev && isLocalDevApi()
			? {
					capabilities: () => authRequest<{ teacherQuickCodeReveal?: boolean }>('testing/capabilities', {}, 'GET').then(({ data }) => !!data?.teacherQuickCodeReveal),
					reveal: (teacherId: string) => transport.request<{ code: string }>('POST', `/core/dev/teachers/${encodeURIComponent(teacherId)}/quick-login-code/reveal`, { body: {} }),
				}
			: {}),
	};
}
