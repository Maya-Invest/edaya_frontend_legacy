import type { GuardianPickerPort } from '$lib/application/guardian-links';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { loadGuardiansPeopleData } from '$lib/api/people-data';
import { safeOptionalEntityList } from '$lib/api/safe-entity-access';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { createRelationshipService } from '$lib/application/guardian-links';
import { authSession } from '$lib/auth/session.svelte';

export const guardianPicker: GuardianPickerPort = {
	scope: () => JSON.stringify([authSession.authUserId, authSession.userId, authSession.schoolId, authSession.grants]),
	schoolId: () => authSession.schoolId ?? '',
	list: async schoolId => (await loadGuardiansPeopleData(getBrowserSchoolClient(), schoolId)).guardians,
};

export const relationships = createRelationshipService({
	links: studentId => safeOptionalEntityList(() => getBrowserSchoolClient().entities.guardianLinks.list({ studentId, $limit: 100 })),
	update: input => runMutation(() => getBrowserSchoolClient().commands.updateGuardianStudentLink(input), { versionKeys: ['guardians', 'students'] }),
	link: input => runMutation(() => getBrowserSchoolClient().commands.linkGuardianToStudent(input), { versionKeys: ['guardians', 'students'] }),
});
