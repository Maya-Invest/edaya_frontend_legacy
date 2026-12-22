import type { ImportDetail, ImportRow } from '../../../../../src/routes/(app)/configuration/tools/application/import-review';
import { describe, expect, test } from 'bun:test';
import JSZip from 'jszip';
import { readCorrections, writeTable } from '../../../../../src/routes/(app)/configuration/tools/adapters/import-workbook';
import { correctionRows, mergeCorrections } from '../../../../../src/routes/(app)/configuration/tools/application/import-corrections';
import { activeRows, reviewCounts } from '../../../../../src/routes/(app)/configuration/tools/application/import-review';

function fixture() {
	const files = ['a', 'b'].map(fileId => ({ fileId, id: fileId + '2', revision: 2, fileName: fileId + '.csv', type: 'students' }));
	const rows = Array.from({ length: 1000 }, (_, i) => {
		const file = files[i < 600 ? 0 : 1]!;
		const id = 'row-' + i;
		const blocked = i % 100 === 0;
		return {
			id, type: file.type, effectiveMode: 'M', source: { fileId: file.fileId, revisionId: file.id, row: (i < 600 ? i : i - 600) + 2 },
			outcome: blocked ? 'blocked' : 'pending', issues: blocked ? [{ severity: 'error', code: 'IMPORT_REFERENCE_UNRESOLVED' }] : [],
			values: { row_id: id, first_name: 'Élève', last_name: 'Kouamé', identifier: String(i).padStart(5, '0'), class_name: blocked ? 'Invalid' : '' },
			proposed: blocked ? null : i % 2 ? {} : { classGroupId: 'class' },
		} as unknown as ImportRow;
	});
	return { files, rows } as unknown as ImportDetail;
}

// Reproduce the SpreadsheetML prefixes and absolute worksheet targets
// written by the external editor used in the live walkthrough.
async function externalWorkbook(formula = false, extraSheet = false) {
	const xml = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
	const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
	const zip = new JSZip();
	const sheets = extraSheet ? [1, 2] : [1];
	zip.file('xl/workbook.xml', `<x:workbook xmlns:x="${xml}" xmlns:r="${rel}"><x:sheets>
		${sheets.map(n => `<x:sheet name="Import${n}" sheetId="${n}" r:id="R${n}"/>`).join('')}
	</x:sheets></x:workbook>`);
	zip.file('xl/_rels/workbook.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
		${sheets.map(n => `<Relationship Id="R${n}" Target="/xl/worksheets/sheet${n}.xml" Type="${rel}/worksheet"/>`).join('')}
	</Relationships>`);
	zip.file('xl/sharedStrings.xml', `<m:sst xmlns:m="${xml}"><m:si><m:t>row_id</m:t></m:si></m:sst>`);
	for (const n of sheets) {
		zip.file(`xl/worksheets/sheet${n}.xml`, `<x:worksheet xmlns:x="${xml}"><x:sheetData>
			<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="str"><x:v>_revision</x:v></x:c><x:c r="C1" t="str"><x:v>class_name</x:v></x:c></x:row>
			<x:row r="2"><x:c r="A2" t="str"><x:v>0001</x:v></x:c><x:c r="B2" t="str"><x:v>r1</x:v></x:c>
			<x:c r="C2" t="str">${formula ? '<x:f>1+1</x:f>' : ''}<x:v>6ème &amp; &lt;x:sheet&gt;</x:v></x:c></x:row>
		</x:sheetData></x:worksheet>`);
	}
	return new File([await zip.generateAsync({ type: 'arraybuffer' })], 'external.xlsx');
}

describe('guided import', () => {
	test('reads prefixed workbooks without changing literal text or leading zeros', async () => {
		expect(await readCorrections([await externalWorkbook()])).toEqual([
			{ row_id: '0001', _revision: 'r1', class_name: '6ème & <x:sheet>' },
		]);
	});

	test('prefixed workbooks still reject formulas and multiple sheets', async () => {
		await expect(readCorrections([await externalWorkbook(true)])).rejects.toThrow('invalidCorrection');
		await expect(readCorrections([await externalWorkbook(false, true)])).rejects.toThrow('invalidCorrection');
	});

	test('warnings are a subset of ready rows and prior revisions are excluded', () => {
		const detail = fixture();
		detail.rows.push({ ...detail.rows[0]!, source: { fileId: 'a', revisionId: 'a1', row: 2 } });
		expect(reviewCounts(activeRows(detail))).toEqual({ ready: 990, warnings: 500, errors: 10, unchanged: 0 });
	});

	test('merges across source files by stable ID, retaining committed and omitted rows in order', () => {
		const detail = fixture();
		detail.rows[1]!.outcome = 'created';
		const edits = correctionRows(detail, [detail.rows[900]!, detail.rows[0]!], '');
		const result = mergeCorrections(detail, edits.map(row => ({ ...row, class_name: '6ème 1' })));
		expect(result.map(plan => [plan.file.fileId, plan.rows.length, plan.changed])).toEqual([['b', 400, 1], ['a', 600, 1]]);
		expect(result[0]!.rows[300]?.class_name).toBe('6ème 1');
		expect(detail.rows[1]!.values).toEqual(result[1]!.rows[1]!);
		expect(result[1]!.rows[100]?.class_name).toBe('Invalid');
		expect(detail.rows[0]!.values.class_name).toBe('Invalid');
	});

	test('rejects stale, duplicate, unrelated, unchanged and incomplete corrections', () => {
		const detail = fixture();
		const [patch] = correctionRows(detail, [detail.rows[0]!], '');
		const change = { ...patch, class_name: '6ème 1' };
		for (const bad of [[change, change], [{ ...change, row_id: 'invalid' }], [{ ...change, _revision: 'a1' }],
			[{ ...change, _source_file: 'b.csv' }], [{ row_id: 'row-0' }], [patch!]])
			expect(() => mergeCorrections(detail, bad)).toThrow();
		detail.rows[0]!.outcome = 'created';
		detail.rows[0]!.issues = [];
		expect(() => mergeCorrections(detail, [change])).toThrow();
	});

	test('students can gain an optional class and date even when the source omitted both columns', () => {
		const detail = fixture();
		const row = detail.rows[1]!;
		delete row.values.class_name;
		const [patch] = correctionRows(detail, [row], '');
		expect(patch).toMatchObject({ class_name: '', enrollment_effective_date: '' });
		const [plan] = mergeCorrections(detail, [{ ...patch, class_name: '6ème 1', enrollment_effective_date: '2026-09-15' }]);
		expect(plan!.rows[1]).toMatchObject({ class_name: '6ème 1', enrollment_effective_date: '2026-09-15' });
		expect(plan!.rows[2]).not.toHaveProperty('enrollment_effective_date');
	});

	for (const extension of ['csv', 'xlsx']) {
		test(extension + ' round-trip preserves multiline text, accents, leading zeros and empty columns', async () => {
			const detail = fixture();
			const rows = correctionRows(detail, [detail.rows[0]!, detail.rows[1]!], 'Classe manquante');
			rows[0]!.last_name = 'Kouamé; "A"\nB';
			const file = await writeTable(rows, 'corrections.' + extension, true);
			expect(await readCorrections([file])).toEqual(rows);
		});
	}
});
