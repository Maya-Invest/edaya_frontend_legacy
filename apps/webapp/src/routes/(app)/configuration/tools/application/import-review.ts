import type { components } from '$lib/api/schema';

export type ImportDetail = components['schemas']['SchoolImportDetail'];
export type ImportRow = ImportDetail['rows'][number];
export type ImportFile = ImportDetail['files'][number];

export function latestFiles(detail: ImportDetail) {
	const latest = new Map<string, ImportFile>();
	for (const file of detail.files) {
		if ((latest.get(file.fileId)?.revision ?? -1) < file.revision)
			latest.set(file.fileId, file);
	}
	return latest;
}

export function activeRows(detail: ImportDetail) {
	const files = latestFiles(detail);
	return detail.rows.filter(row => files.get(row.source.fileId)?.id === row.source.revisionId);
}

export function blocked(row: ImportRow) {
	return ['blocked', 'failed', 'dependency_blocked'].includes(row.outcome)
		|| row.issues.some(issue => issue.severity === 'error');
}

export function missingClass(row: ImportRow) {
	return row.type === 'students' && row.proposed !== null && !row.proposed.classGroupId
		&& ['pending', 'created', 'updated'].includes(row.outcome) && !blocked(row);
}

export function warning(row: ImportRow) {
	return missingClass(row) || row.issues.some(issue => issue.severity === 'warning');
}

export function rowLabel(row: ImportRow) {
	const v = row.values;
	return [v.first_name, v.last_name, v.name, v.reference, v.identifier, v.teacher_identifier, v.guardian_identifier, v.student_identifier, v.class_name, v.subject_name, v.catalog_service_name].filter(Boolean).join(' · ')
		|| String(v.source_id || v.target_id || row.source.row);
}

export function reviewCounts(rows: ImportRow[]) {
	return {
		ready: rows.filter(row => row.outcome === 'pending').length,
		errors: rows.filter(blocked).length,
		warnings: rows.filter(warning).length,
		unchanged: rows.filter(row => row.outcome === 'unchanged' || row.outcome === 'skipped').length,
	};
}
