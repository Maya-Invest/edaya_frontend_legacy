import type { SubjectProgressionPort } from '../application/subject-progression';
import { deleteSubjectMatterMutation, loadTeachingSubjectProgressionRows, saveSubjectMatterMutation } from '$lib/api/mutations/subject-matter.mutations';

export function composeSubjectProgression(): SubjectProgressionPort {
	return {
		deleteSubjectMatterMutation,
		loadTeachingSubjectProgressionRows,
		saveSubjectMatterMutation,
	};
}
