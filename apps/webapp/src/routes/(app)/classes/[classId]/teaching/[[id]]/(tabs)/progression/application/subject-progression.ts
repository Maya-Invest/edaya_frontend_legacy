import type { deleteSubjectMatterMutation, loadTeachingSubjectProgressionRows, saveSubjectMatterMutation } from '$lib/api/mutations/subject-matter.mutations';

export interface SubjectProgressionPort {
	deleteSubjectMatterMutation: typeof deleteSubjectMatterMutation;
	loadTeachingSubjectProgressionRows: typeof loadTeachingSubjectProgressionRows;
	saveSubjectMatterMutation: typeof saveSubjectMatterMutation;
}
