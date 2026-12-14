import type { TeacherDirectory } from '../application/directory';
import { academicContext } from '$lib/academic/context.svelte';
import { loadDocumentIssuances, loadDocumentTemplates } from '$lib/api/documents-data';
import { entitiesByIds, listAllEntityPagesForIdFilters, teacherAssignmentsForTeachers } from '$lib/api/entity-list-filters';
import { loadStaffFeedbackTeacherTargets } from '$lib/api/family-feedback-data';
import { downloadDocumentMutation, requestDocumentIssuanceMutation, retryDocumentIssuanceMutation, voidDocumentIssuanceMutation } from '$lib/api/mutations/documents.mutations';
import { sendAccountInvitationMutation } from '$lib/api/mutations/invitation.mutations';
import { updateTeacherProfilePhotoMutation } from '$lib/api/mutations/profile-photo.mutations';
import { directoryQueries } from '$lib/api/performance';
import { getBrowserSchoolClient, routeReadClient } from '$lib/api/school-client';
import { loadClassSubjectLabels } from '$lib/api/subjects-data';
import { assignTeacherCommand } from '$lib/api/teacher-assignment-command';
import { fetchTeacherById, fetchTeachersPage, mapTeacher, mapTeachers } from '$lib/api/teachers-data';
import { authSession } from '$lib/auth/session.svelte';
import { appGoto } from '$lib/navigation/app-navigation';
import { humanCreationInput, teacherIdentityPayload } from '$lib/people-profile-fields';
import { runTeacherRouteMutation } from '../lib/teacher-route-mutation';

export function teacherDirectory(): TeacherDirectory {
	const scope = () => ({
		schoolId: authSession.schoolId ?? academicContext.schools[0]?.id ?? '',
		academicYearId: academicContext.yearId || academicContext.year?.id || academicContext.years[0]?.id || '',
	});
	return {
		scope,
		nextId: prefix => `${prefix}-${Date.now().toString(36)}`,
		identity: () => JSON.stringify([scope(), authSession.authUserId, authSession.userId, academicContext.scopeGeneration, authSession.grants]),
		year: () => academicContext.yearId,
		period: () => academicContext.periodId,
		navigate: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
		directoryQueries,
		async page(input, signal) {
			const result = await getBrowserSchoolClient().queries.getTeacherDirectory(input, { signal });
			signal.throwIfAborted();
			return { result, teachers: mapTeachers(result.teachers) };
		},
		legacyPage: (signal, context, input) => fetchTeachersPage(routeReadClient(signal), context, input),
		detail: id => fetchTeacherById(getBrowserSchoolClient(), id),
		labels: ids => loadClassSubjectLabels(getBrowserSchoolClient(), ids),
		unavailable: (teacherId, academicYearId) => getBrowserSchoolClient().entities.teacherUnavailabilities.list({
			teacherId,
			academicYearId,
			$orderBy: [{ field: 'effectiveFrom', direction: 'asc' }],
		}),
		async choices(classGroupId) {
			const client = getBrowserSchoolClient();
			const classSubjects = await client.entities.classSubjects.list({ classGroupId });
			const ids = [...new Set(classSubjects.map(entry => entry.subjectId))];
			const subjects = ids.length ? await client.entities.subjects.list(entitiesByIds(ids)) : [];
			return { classSubjects, subjects };
		},
		assignments: (teacherId, academicYearId) => getBrowserSchoolClient().entities.teacherAssignments.list({
			...teacherAssignmentsForTeachers([teacherId]),
			academicYearId,
		}),
		activeAssignments: (teacherId, academicYearId) => listAllEntityPagesForIdFilters(
			query => getBrowserSchoolClient().entities.teacherAssignments.list(query),
			[{ field: 'teacherId', ids: [teacherId] }],
			{ extraQuery: { academicYearId, status: 'active' } },
		),
		assessments: (classIds, periodId) => listAllEntityPagesForIdFilters(
			query => getBrowserSchoolClient().entities.assessments.list(query),
			[{ field: 'classGroupId', ids: classIds }],
			{ extraQuery: { periodId } },
		),
		targets: (teacherId, academicYearId, signal) => loadStaffFeedbackTeacherTargets(getBrowserSchoolClient(), { teacherId, academicYearId }, signal),
		documents: {
			list: (teacherId, academicYearId) => {
				const client = getBrowserSchoolClient();
				return Promise.all([loadDocumentIssuances(client, { sourceId: teacherId, academicYearId }), loadDocumentTemplates(client)]);
			},
			retry: retryDocumentIssuanceMutation,
			download: downloadDocumentMutation,
			request: requestDocumentIssuanceMutation,
			cancel: voidDocumentIssuanceMutation,
		},
		timetable: {
			get years() { return academicContext.years; },
			get schools() { return academicContext.schools; },
			read: input => getBrowserSchoolClient().queries.getTeacherTimetable(input),
		},
		commands: {
			creation: humanCreationInput,
			identity: teacherIdentityPayload,
			schoolId: () => scope().schoolId,
			mutate: runTeacherRouteMutation,
			invite: sendAccountInvitationMutation,
			photo: updateTeacherProfilePhotoMutation,
			get: teacherId => getBrowserSchoolClient().entities.teachers.get(teacherId),
			map: mapTeacher,
			register: input => getBrowserSchoolClient().commands.registerTeacher(input),
			update: input => getBrowserSchoolClient().commands.updateTeacherProfile(input),
			status: input => getBrowserSchoolClient().commands.updateTeacherStatus(input),
			remove: input => getBrowserSchoolClient().commands.removeTeacher(input),
			assign: input => getBrowserSchoolClient().commands.assignTeacher(assignTeacherCommand(input)),
			unassign: input => getBrowserSchoolClient().commands.removeTeacherAssignment(input),
			saveRule: rule => getBrowserSchoolClient().entities.teacherUnavailabilities.save(rule),
			deleteRule: id => getBrowserSchoolClient().entities.teacherUnavailabilities.delete({ id }),
		},
	};
}
