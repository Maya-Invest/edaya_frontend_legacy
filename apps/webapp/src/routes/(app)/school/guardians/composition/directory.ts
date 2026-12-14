import type { GuardianDirectory } from '../application/directory';
import { academicContext } from '$lib/academic/context.svelte';
import { fetchGuardianById, loadGuardiansPeopleData, loadGuardiansPeopleDataPage, mapPeopleData } from '$lib/api/people-data';
import { directoryQueries } from '$lib/api/performance';
import { displayProfilePhotoUrl, uploadProfilePhoto } from '$lib/api/profile-photo-upload';
import { getBrowserSchoolClient, routeReadClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { appGoto } from '$lib/navigation/app-navigation';
import { guardianIdentityPayload, humanCreationInput } from '$lib/people-profile-fields';
import { runGuardianRouteMutation } from '../lib/guardian-route-mutation';

export function guardianDirectory(): GuardianDirectory {
	return {
		scope: () => JSON.stringify([authSession.authUserId, authSession.schoolId, authSession.userId, authSession.subjectId, academicContext.scopeGeneration, academicContext.yearId, authSession.grants]),
		schoolId: () => authSession.schoolId ?? '',
		navigate: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
		directoryQueries,
		async page(query, signal) {
			const result = await getBrowserSchoolClient().queries.getGuardianDirectory(query, { signal });
			signal.throwIfAborted();
			const { guardians, students } = mapPeopleData(result);
			return { total: result.total, guardians, students };
		},
		legacyPage: (signal, query) => loadGuardiansPeopleDataPage(routeReadClient(signal), query),
		roster: (schoolId, signal) => loadGuardiansPeopleData(routeReadClient(signal), schoolId),
		detail: (id, signal) => fetchGuardianById(routeReadClient(signal), id),
		commands: {
			schoolId: () => authSession.schoolId ?? academicContext.schools[0]?.id ?? 'sch-edaya-ci-cocody',
			identity: guardianIdentityPayload,
			creation: humanCreationInput,
			mutate: runGuardianRouteMutation,
			register: input => getBrowserSchoolClient().commands.registerGuardian(input),
			update: input => getBrowserSchoolClient().commands.updateGuardianProfile(input),
			remove: input => getBrowserSchoolClient().commands.removeGuardian(input),
			upload: (schoolId, ownerId, file) => uploadProfilePhoto({ ownerKind: 'guardian', ownerId, file, schoolId }),
			photoUrl: displayProfilePhotoUrl,
		},
	};
}
