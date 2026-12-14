import type { academicContext } from '$lib/academic/context.svelte';
import type { executeMutation } from '$lib/api/mutations/execute-mutation';
import type { generateSchoolTimetable } from '$lib/api/mutations/timetable-generation.mutations';
import type { SchoolEntity } from '$lib/application/school-operations';
import type { entityVersions } from '$lib/entity-versions.svelte';
import type { toast } from '$lib/toast.svelte';

export interface TimetablePlanningPort {
	listClassSubjects: SchoolEntity<'classSubjects', 'list'>;
	listSubjects: SchoolEntity<'subjects', 'list'>;
	listTeacherAssignments: SchoolEntity<'teacherAssignments', 'list'>;
	listTeachers: SchoolEntity<'teachers', 'list'>;
	translate: (key: string, vars?: Record<string, string | number>) => string;
	language: () => 'en' | 'fr';
	academicContext: Pick<typeof academicContext, 'classes' | 'gradeLevels' | 'period' | 'schools' | 'year' | 'yearId'>;
	executeMutation: typeof executeMutation;
	generateSchoolTimetable: typeof generateSchoolTimetable;
	entityVersions: Pick<typeof entityVersions, 'bump'>;
	toast: Pick<typeof toast, 'error' | 'success'>;
}
