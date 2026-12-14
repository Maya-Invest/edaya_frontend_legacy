import type { GradeHistoryPort } from '../application/history';
import type { HistoryScope } from '../lib/student-history-state.svelte';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { ApiError } from '@maya-invest/edaya-api-client';

export const historyScope: HistoryScope = {
	identity: schoolScopeIdentity,
	denied: error => error instanceof ApiError && (error.status === 401 || error.status === 403),
};

export const gradeHistory: GradeHistoryPort = {
	read: (studentId, subject, cursor, signal) => getBrowserSchoolClient().queries.getStudentGradeHistory({ studentId, subject, cursor }, { signal }),
};
