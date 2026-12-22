import type { Cells } from '../application/import-corrections';
import { check } from '../application/import-corrections';

const limit = 5 * 1024 * 1024;

async function workbook() {
	const { default: ExcelJS } = await import('exceljs');
	return new ExcelJS.Workbook();
}

async function matrix(file: File) {
	check(file.size <= limit, 'fileLimit');
	if (/\.csv$/i.test(file.name)) {
		const { parse } = await import('csv-parse/browser/esm/sync');
		const text = await file.text();
		const delimiter = text.split(/\r?\n/, 1)[0]?.match(/[;,\t]/)?.[0] ?? ';';
		return parse(text, { delimiter, bom: true, skip_empty_lines: true, max_record_size: limit }) as string[][];
	}
	check(/\.xlsx$/i.test(file.name));
	const { excelReaderInput } = await import('./import-xlsx');
	const book = await workbook();
	await book.xlsx.load(await excelReaderInput(await file.arrayBuffer()));
	const sheet = book.worksheets[0];
	check(book.worksheets.length === 1 && sheet && sheet.rowCount <= 10001 && sheet.columnCount <= 256);
	const records: string[][] = [];
	sheet.eachRow((row) => {
		const values = Array.from({ length: sheet.columnCount }, (_, i) => {
			const cell = row.getCell(i + 1);
			if (cell.value instanceof Date)
				return cell.value.toISOString().slice(0, 10);
			check(typeof cell.value !== 'object' || cell.value === null);
			return cell.text;
		});
		if (values.some(value => value.trim()))
			records.push(values);
	});
	return records;
}

// The count shown before upload is provisional. Validation supplies the final count.
export async function countSourceRows(file: File) {
	const [, ...records] = await matrix(file);
	return records.length;
}

export async function readCorrections(files: File[]): Promise<Cells[]> {
	const patches: Cells[] = [];
	for (const file of files) {
		const [keys, ...records] = await matrix(file);
		check(keys?.includes('row_id') && keys.includes('_revision') && records.length
			&& keys.every(Boolean) && new Set(keys).size === keys.length);
		check(patches.length + records.length <= 10000);
		for (const row of records) {
			check(row.length === keys.length);
			patches.push(Object.fromEntries(keys.map((key, i) => [key, row[i] ?? ''])));
		}
	}
	return patches;
}

function csvCell(value: string, protect: boolean) {
	const safe = protect && /^\s*[=+@-]/.test(value) && !/^\+[0-9 -]+$/.test(value) ? `'${value}` : value;
	return `"${safe.replaceAll('"', '""')}"`;
}

export async function writeTable(rows: Cells[], name: string, external: boolean) {
	const headers = [...new Set(rows.flatMap(row => Object.keys(row)))];
	const values = rows.map(row => headers.map(key => row[key] ?? ''));
	if (/\.csv$/i.test(name)) {
		const lines = [headers, ...values].map(line => line.map(value => csvCell(value, external)).join(';'));
		return new File(['\uFEFF', lines.join('\r\n')], name, { type: 'text/csv' });
	}
	const book = await workbook();
	const sheet = book.addWorksheet('Import');
	sheet.columns = headers.map(header => ({ header, width: header === '_issues' ? 52 : 23 }));
	sheet.addRows(values);
	sheet.views = [{ state: 'frozen', ySplit: 1 }];
	sheet.getRow(1).font = { bold: true };
	return new File([await book.xlsx.writeBuffer()], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export async function saveCorrections(rows: Cells[], format: 'csv' | 'xlsx', current: () => boolean) {
	const file = await writeTable(rows, `corrections.${format}`, true);
	if (!current())
		return;
	const link = document.createElement('a');
	link.href = URL.createObjectURL(file);
	link.download = file.name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
