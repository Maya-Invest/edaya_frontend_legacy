import type { SubjectProgressionPort } from '../application/subject-progression';
import { deleteSubjectMatterMutation, loadCatalogSubjectMatterRows, loadSubjectMatterDrawerRows, saveSubjectMatterMutation } from '$lib/api/mutations/subject-matter.mutations';

export function composeSubjectProgression(): SubjectProgressionPort {
	return {
		deleteSubjectMatterMutation,
		loadCatalogSubjectMatterRows,
		loadSubjectMatterDrawerRows,
		saveSubjectMatterMutation,
	};
}
