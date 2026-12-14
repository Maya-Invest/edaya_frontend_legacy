import { runRouteMutation } from '$lib/api/mutations/route-mutation';
import { createMembershipSchoolClient, getBrowserSchoolClient } from '$lib/api/school-client';
import { createSchoolAdministration } from './application/service';

export function schoolAdministration() {
	return createSchoolAdministration({
		profiles: () => getBrowserSchoolClient().authorization.profiles(),
		forSchool: membership => (membership ? createMembershipSchoolClient(membership) : getBrowserSchoolClient()).authorization,
		id: () => crypto.randomUUID(),
		mutate: request => runRouteMutation({ request, versionKeys: ['school'] }),
	});
}
