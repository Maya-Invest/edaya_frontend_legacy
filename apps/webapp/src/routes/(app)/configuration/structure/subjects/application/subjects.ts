import type { createScheduleMutation } from '$lib/api/mutations/schedule.mutations';
import type { removeSubjectMutation } from '$lib/api/mutations/subject-offerings.mutations';
import type { createSubjectForClassMutation, createSubjectForGradeLevelMutation, updateSubjectMutation } from '$lib/api/mutations/subject.mutations';
import type { loadSubjectCategories } from '$lib/api/subject-categories-data';
import type { BoundOperation, SchoolCommand, SchoolEntity } from '$lib/application/school-operations';
import type { loadSubjectParticipationRevisions } from '$lib/subjects/update-subject';
import type { loadSubjectsSlice, querySubjectsListPage } from '../lib/subjects-queries';
import type { runSubjectsRouteMutation } from '../lib/subjects-route-mutation';

export interface SubjectsPort {
	configureReportModules: SchoolCommand<'configureReportModules'>;
	configureReportSettings: SchoolCommand<'configureReportSettings'>;
	deleteClassSubjects: SchoolEntity<'classSubjects', 'delete'>;
	createScheduleMutation: typeof createScheduleMutation;
	removeSubjectMutation: typeof removeSubjectMutation;
	createSubjectForClassMutation: typeof createSubjectForClassMutation;
	createSubjectForGradeLevelMutation: typeof createSubjectForGradeLevelMutation;
	updateSubjectMutation: typeof updateSubjectMutation;
	loadSubjectCategories: BoundOperation<typeof loadSubjectCategories>;
	loadSubjectParticipationRevisions: BoundOperation<typeof loadSubjectParticipationRevisions>;
	loadSubjectsSlice: BoundOperation<typeof loadSubjectsSlice>;
	querySubjectsListPage: BoundOperation<typeof querySubjectsListPage>;
	runSubjectsRouteMutation: typeof runSubjectsRouteMutation;
}
