import type { deleteSubjectMatterMutation, loadCatalogSubjectMatterRows, loadSubjectMatterDrawerRows, saveSubjectMatterMutation } from '$lib/api/mutations/subject-matter.mutations';

export interface SubjectProgressionPort {
	deleteSubjectMatterMutation: typeof deleteSubjectMatterMutation;
	loadCatalogSubjectMatterRows: typeof loadCatalogSubjectMatterRows;
	loadSubjectMatterDrawerRows: typeof loadSubjectMatterDrawerRows;
	saveSubjectMatterMutation: typeof saveSubjectMatterMutation;
}
