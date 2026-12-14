import type { TimetablePlanningPort } from '../application/timetable-planning';
import { academicContext } from '$lib/academic/context.svelte';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { generateSchoolTimetable } from '$lib/api/mutations/timetable-generation.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { entityVersions } from '$lib/entity-versions.svelte';
import { lang, t } from '$lib/i18n';
import { toast } from '$lib/toast.svelte';
import { get } from 'svelte/store';

export function composeTimetablePlanning(): TimetablePlanningPort {
	return {
		listClassSubjects: (...args) => getBrowserSchoolClient().entities.classSubjects.list(...args),
		listSubjects: (...args) => getBrowserSchoolClient().entities.subjects.list(...args),
		listTeacherAssignments: (...args) => getBrowserSchoolClient().entities.teacherAssignments.list(...args),
		listTeachers: (...args) => getBrowserSchoolClient().entities.teachers.list(...args),
		translate: (key, vars) => get(t)(key, vars),
		language: () => get(lang),
		academicContext,
		executeMutation,
		generateSchoolTimetable,
		entityVersions,
		toast,
	};
}
