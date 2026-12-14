import type { ProfileDependencies } from '../application/profile';
import { academicContext } from '$lib/academic/context.svelte';
import { listAllEntityPages, listAllEntityPagesByIds, recordsForStudent, uniqueIds } from '$lib/api/entity-list-filters';
import { updateStudentStatusMutation, upsertStudentHealthProfileMutation } from '$lib/api/mutations/student-ops.mutations';
import { mapGuardians } from '$lib/api/people-data';
import { workspaceQuery } from '$lib/api/performance';
import { stableRequestId, studentPhotoCommandStorageKey } from '$lib/api/profile-photo-request';
import { displayProfilePhotoUrl, uploadProfilePhoto } from '$lib/api/profile-photo-upload';
import { safeOptionalEntityList } from '$lib/api/safe-entity-access';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { fetchStaffMembers } from '$lib/api/staff-data';
import { mapHealthProfiles, mapNoteCategory, mapPedagogicalNotes } from '$lib/api/student-360-data';
import { authSession } from '$lib/auth/session.svelte';
import { nowIso } from '$lib/date/format';
import { hasPermission } from '$lib/permissions';
import { createProfileService } from '../application/profile';
import { runStudentRouteMutation } from '../lib/student-route-mutation';

export function profileDependencies(): ProfileDependencies {
	const schoolId = () => authSession.schoolId ?? academicContext.schools[0]?.id ?? '';
	return {
		service: createProfileService({
			update: input => getBrowserSchoolClient().commands.updateStudentProfile(input),
			link: input => getBrowserSchoolClient().commands.linkGuardianToStudent(input),
			addNote: input => getBrowserSchoolClient().commands.createStudentNote(input),
			editNote: input => getBrowserSchoolClient().commands.updateStudentNote(input),
			publish: input => getBrowserSchoolClient().commands.publishStudentPhoto(input),
			review: input => getBrowserSchoolClient().commands.reviewStudentPhoto(input),
			upload: (schoolId, ownerId, file) => uploadProfilePhoto({ ownerKind: 'student', schoolId, ownerId, file }),
			photoUrl: displayProfilePhotoUrl,
			requestId: (operation, studentId) => stableRequestId(studentPhotoCommandStorageKey(operation, studentId)),
			now: nowIso,
			nextId: () => crypto.randomUUID(),
		}),
		schoolId,
		scope: () => [academicContext.scopeGeneration, authSession.authUserId, authSession.userId, authSession.schoolId, academicContext.yearId, authSession.grants],
		authorId: () => authSession.userProfile?.id ?? '',
		can: hasPermission,
		saveHealth: upsertStudentHealthProfileMutation,
		updateStatus: updateStudentStatusMutation,
		mutate: runStudentRouteMutation,
		mapCategory: mapNoteCategory,
		async health(studentId) {
			const rows = await getBrowserSchoolClient().entities.studentHealthProfiles.list(recordsForStudent(studentId));
			return mapHealthProfiles(rows)[studentId];
		},
		async notes(studentId, signal) {
			const client = getBrowserSchoolClient();
			const includeAuthors = Boolean(hasPermission('STAFF_READ') && schoolId() && academicContext.yearId);
			if (workspaceQuery('notes')) {
				const { notes, authors } = await client.queries.getStudentNotesWithAuthors({ studentId, includeAuthors }, { signal });
				return { pedagogicalNotes: mapPedagogicalNotes(notes), staff: authors };
			}
			const [notes, staff] = await Promise.all([
				client.entities.studentNotes.list(recordsForStudent(studentId)),
				includeAuthors ? safeOptionalEntityList(() => fetchStaffMembers(client, { schoolId: schoolId(), academicYearId: academicContext.yearId })) : Promise.resolve([]),
			]);
			return { pedagogicalNotes: mapPedagogicalNotes(notes), staff };
		},
		async guardians(studentId, signal) {
			const client = getBrowserSchoolClient();
			if (workspaceQuery('contacts')) {
				const { guardians, links } = await client.queries.getStudentContacts({ studentId }, { signal });
				return mapGuardians(guardians, links);
			}
			const links = await listAllEntityPages(query => client.entities.guardianLinks.list(query), { baseQuery: recordsForStudent(studentId) });
			const guardians = await listAllEntityPagesByIds(query => client.entities.guardians.list(query), uniqueIds(links.map(link => link.guardianId)));
			return mapGuardians(guardians, links);
		},
	};
}
