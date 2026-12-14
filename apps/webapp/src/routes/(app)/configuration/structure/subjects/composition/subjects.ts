import type { SubjectsPort } from '../application/subjects';
import { createScheduleMutation } from '$lib/api/mutations/schedule.mutations';
import { removeSubjectMutation } from '$lib/api/mutations/subject-offerings.mutations';
import { createSubjectForClassMutation, createSubjectForGradeLevelMutation, updateSubjectMutation } from '$lib/api/mutations/subject.mutations';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { loadSubjectCategories } from '$lib/api/subject-categories-data';
import { loadSubjectParticipationRevisions } from '$lib/subjects/update-subject';
import { loadSubjectsSlice, querySubjectsListPage } from '../lib/subjects-queries';
import { runSubjectsRouteMutation } from '../lib/subjects-route-mutation';

export function composeSubjects(): SubjectsPort {
	return {
		configureReportModules: (...args) => getBrowserSchoolClient().commands.configureReportModules(...args),
		configureReportSettings: (...args) => getBrowserSchoolClient().commands.configureReportSettings(...args),
		deleteClassSubjects: (...args) => getBrowserSchoolClient().entities.classSubjects.delete(...args),
		createScheduleMutation,
		removeSubjectMutation,
		createSubjectForClassMutation,
		createSubjectForGradeLevelMutation,
		updateSubjectMutation,
		loadSubjectCategories: (...args) => loadSubjectCategories(getBrowserSchoolClient(), ...args),
		loadSubjectParticipationRevisions: (...args) => loadSubjectParticipationRevisions(getBrowserSchoolClient(), ...args),
		loadSubjectsSlice: (...args) => loadSubjectsSlice(getBrowserSchoolClient, ...args),
		querySubjectsListPage: (...args) => querySubjectsListPage(getBrowserSchoolClient, ...args),
		runSubjectsRouteMutation,
	};
}
