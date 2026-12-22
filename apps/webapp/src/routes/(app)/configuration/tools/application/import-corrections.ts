import type { ImportDetail, ImportFile, ImportRow } from './import-review';
import { activeRows, blocked, latestFiles, missingClass, warning } from './import-review';

export type Cells = Record<string, string>;
export interface Replacement {
	file: ImportFile;
	changed: number;
	rows: Cells[];
}
export class CorrectionError extends Error {}

export function check(condition: unknown, key = 'invalidCorrection'): asserts condition {
	if (!condition)
		throw new CorrectionError(key);
}

// Preserve the server's canonical source cells. Proposed records can contain
// defaults and resolved IDs that would change the input of a committed row.
function source(row: ImportRow): Cells {
	const cells: Cells = Object.create(null);
	for (const [key, value] of Object.entries(row.values)) {
		if (!key.startsWith('_'))
			cells[key] = String(value ?? '');
	}
	for (const issue of row.issues) {
		if (issue.code === 'IMPORT_COLUMN_UNSUPPORTED' && issue.column)
			cells[issue.column] = String(row.raw[issue.column] ?? '');
	}
	cells.row_id = row.id;
	return cells;
}

function eligible(row: ImportRow) {
	return blocked(row) || (row.outcome === 'pending' && warning(row));
}

export function correctionRows(detail: ImportDetail, selection: ImportRow[], unassigned: string): Cells[] {
	const files = latestFiles(detail);
	return selection.filter(eligible).map(row => ({
		row_id: row.id,
		_source_file: files.get(row.source.fileId)!.fileName,
		_source_row: String(row.source.row),
		_issues: [...row.issues.map(i => [i.code, i.column].filter(Boolean).join(' · ')), missingClass(row) ? unassigned : ''].filter(Boolean).join(' / '),
		_revision: row.source.revisionId,
		...(row.type === 'students' && row.effectiveMode !== 'O' ? { class_name: '', enrollment_effective_date: '' } : {}),
		...source(row),
	}));
}

export function mergeCorrections(detail: ImportDetail, changes: Cells[]): Replacement[] {
	const files = latestFiles(detail);
	const rows = activeRows(detail);
	const byId = new Map(rows.map(row => [row.id, row]));
	const seen = new Set<string>();
	const changed = new Map<string, Cells>();
	const touched = new Map<string, Replacement>();
	for (const patch of changes) {
		const row = byId.get(patch.row_id);
		check(row && !seen.has(row.id) && eligible(row));
		seen.add(row.id);
		const file = files.get(row.source.fileId)!;
		check(patch._revision === file.id && patch._source_file === file.fileName
			&& Number(patch._source_row) === row.source.row, 'staleCorrection');
		const values = source(row);
		// A reduced workbook may contain the union of several files' columns.
		// Never introduce an omitted blank column into a different file.
		check(Object.keys(values).every(key => Object.hasOwn(patch, key)));
		let edited = false;
		for (const [key, value] of Object.entries(patch)) {
			if (key.startsWith('_') || key === 'row_id' || value === (values[key] ?? ''))
				continue;
			check(Object.hasOwn(values, key) || row.effectiveMode !== 'O', 'overwriteColumn');
			values[key] = value;
			edited = true;
		}
		if (!edited)
			continue;
		changed.set(row.id, values);
		const plan = touched.get(file.fileId) ?? { file, rows: [], changed: 0 };
		plan.changed++;
		touched.set(file.fileId, plan);
	}
	check(changed.size, 'noEdits');
	for (const row of rows.sort((a, b) => a.source.row - b.source.row)) {
		const plan = touched.get(row.source.fileId);
		if (plan)
			plan.rows.push(changed.get(row.id) ?? source(row));
	}
	// The API replaces an entire file. Extra headers affect all overwrite rows.
	for (const plan of touched.values()) {
		const columns = new Set(plan.rows.flatMap(row => Object.keys(row)));
		for (const row of plan.rows) {
			if (byId.get(row.row_id)?.effectiveMode === 'O')
				check([...columns].every(key => Object.hasOwn(row, key)), 'overwriteColumn');
		}
	}
	return [...touched.values()];
}
