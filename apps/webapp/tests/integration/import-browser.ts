import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import ExcelJS from 'exceljs';
import { chromium } from 'playwright';
import { ensurePlaywrightChromium } from '../../scripts/playwright-browsers';
import { waitForResolvedAcademicYearId } from '../../scripts/qa-harness-ui';
import { QA_TEMPLATE_MATRIX_RUNNABLE } from '../../scripts/qa-template-matrix';
import { emptyEntities } from '../../scripts/qa-matrix-support';
import { apiFetch } from './setup/journey-api';
import { exerciseImportProgress } from './support/import-progress';
import { exerciseImport, IMPORT_SCENARIOS } from './support/import-workflows';
import { passwordlessApiLogin } from './support/passwordless';

const artifacts = process.env.INTEGRATION_ARTIFACT_DIR ?? '.focused-run/imports-ui';
mkdirSync(artifacts, { recursive: true });
const base = (process.env.WEBAPP_URL ?? 'http://localhost:5173').replace(/\/+$/, '');
assert(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
ensurePlaywrightChromium();
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(30_000);
const errors: string[] = [];
page.on('pageerror', error => errors.push(error.message));
try {
	await passwordlessApiLogin(page, base, 'a.kone@ecole-ci.edaya.dev');
	await page.goto(`${base}/dashboard`);
	await page.waitForURL(/\/dashboard/);
	const year = await waitForResolvedAcademicYearId(page);
	async function request(path: string, data: unknown) {
		const response = await apiFetch(page, base, `/core/${path}`, { method: 'POST', data, headers: { 'x-actor-kind': 'staff' }, schoolId: 'sch-edaya-ci-cocody', academicYearId: year });
		assert(response.ok(), `${path}: ${response.status()} ${await response.text()}`);
		return response.json();
	}
	const schoolId = 'sch-edaya-ci-cocody';
	const grades = await request('entities/grade-levels/list', { schoolId }) as { id: string }[];
	const grade = grades.find((item: { id: string }) => item.id.includes('6e')) ?? grades[0];
	assert(grade);
	const classId = crypto.randomUUID();
	await request('commands/create-class-group', { id: classId, schoolId, academicYearId: year, gradeLevelId: grade.id, name: `Import QA ${classId.slice(0, 6)}`, capacity: 100 });
	const offerings = await request('entities/class-subjects/list', { classGroupId: classId }) as { id: string }[];
	assert(offerings.length, 'Import fixture requires configured subjects for the selected grade');
	const entities = { ...emptyEntities(), classId, teachingId: offerings[0].id };
	const provisionedActions = new Set(QA_TEMPLATE_MATRIX_RUNNABLE.map(row => row.action));
	const types = process.env.EDAYA_IMPORT_PROGRESS_ONLY === 'true'
		? ['students'] as const
		: (Object.keys(IMPORT_SCENARIOS) as (keyof typeof IMPORT_SCENARIOS)[])
			.filter(type => process.env.EDAYA_IMPORT_ALL_TYPES === 'true' || type === 'students' || !provisionedActions.has(IMPORT_SCENARIOS[type]));
	for (const type of types) {
		console.log(await exerciseImport(page, base, type, entities));
	}
	if (process.env.EDAYA_IMPORT_ALL_TYPES === 'true') {
		await page.getByTestId('import-new').click();
		await page.getByTestId('import-type-students').click();
		const prefix = crypto.randomUUID().slice(0, 8);
		const source = (i: number) => ({
			name: `students-${i}.csv`,
			mimeType: 'text/csv',
			buffer: Buffer.from(`first_name;last_name;identifier;class_name\nAya;Essai;${prefix}-${i}-1;\nAwa;Essai;${prefix}-${i}-2;unknown-${prefix}\n`),
		});
		const progress = (state: string, blocked: number) => page.locator(`[data-testid="import-progress"][data-state="${state}"][data-blocked="${blocked}"]`).waitFor({ timeout: 60000 });
		await page.getByTestId('import-file-input').setInputFiles([source(1), source(2)]);
		await page.getByTestId('import-upload').click();
		await progress('validated', 2);
		assert.equal(await page.getByTestId('import-row').count(), 2);
		await page.getByTestId('import-continue').click();
		await page.getByTestId('import-confirm').click();
		await progress('completed', 2);
		assert.equal(await page.getByTestId('import-progress').getAttribute('data-created'), '2');
		await page.getByTestId('import-retry').click();
		await progress('validated', 2);
		const download = page.waitForEvent('download');
		await page.getByTestId('import-download-issues').click();
		const book = new ExcelJS.Workbook();
		await book.xlsx.readFile(await (await download).path());
		const sheet = book.worksheets[0]!;
		assert.equal(sheet.rowCount, 3, 'Only the two blocked rows should be exported');
		const column = (sheet.getRow(1).values as ExcelJS.CellValue[]).indexOf('class_name');
		assert(column > 0);
		for (const row of [2, 3]) {
			const cell = sheet.getCell(row, column);
			assert.equal(cell.value, `unknown-${prefix}`);
			cell.value = '';
		}
		await page.getByTestId('import-open-corrections').click();
		await page.getByTestId('import-correction-input').setInputFiles({
			name: 'corrections.xlsx',
			mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			buffer: Buffer.from(await book.xlsx.writeBuffer()),
		});
		await page.getByTestId('import-apply').click();
		await progress('validated', 0);
		await page.getByTestId('import-continue').click();
		await page.getByTestId('import-confirm').click();
		await progress('completed', 0);
		assert.equal(await page.getByTestId('import-progress').getAttribute('data-created'), '4');
		console.log('Two-file partial import, correction workbook and retry passed.');
	}
	await exerciseImportProgress(page, artifacts);
	await page.getByTestId('import-progress').waitFor();
	await page.screenshot({ path: resolve(artifacts, 'import-desktop.png'), fullPage: true });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.screenshot({ path: resolve(artifacts, 'import-mobile.png'), fullPage: true });
	assert.deepEqual(errors, []);
	console.log(`${types.length} import types passed real API/browser save and reload checks; French/English progress, completion, scope and permission checks passed.`);
}
catch (error) {
	await page.screenshot({ path: resolve(artifacts, 'import-failure.png'), fullPage: true }).catch(() => {});
	throw error;
}
finally {
	await browser.close();
}
