import type { AdministrationRoute } from './state.svelte';
import { page } from '$app/state';
import { runRouteMutation } from '$lib/api/mutations/route-mutation';
import { createMembershipSchoolClient, getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { appGoto } from '$lib/navigation/app-navigation';
import { createSchoolAdministration } from './application/service';

export function schoolAdministration() {
	return createSchoolAdministration({
		profiles: () => getBrowserSchoolClient().authorization.profiles(),
		forSchool: membership => (membership ? createMembershipSchoolClient(membership) : getBrowserSchoolClient()).authorization,
		id: () => crypto.randomUUID(),
		mutate: request => runRouteMutation({ request, versionKeys: ['school'] }),
	});
}

export const administrationRoute: AdministrationRoute = {
	url: () => page.url,
	school: () => authSession.schoolId,
	navigate: href => appGoto(href, { noScroll: true, keepFocus: true }),
};
