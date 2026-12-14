import { expect, test } from 'bun:test';
import { IMPORT_TYPE_DEFINITIONS } from '$lib/import/catalog/metadata';

const types = [
	'students', 'guardians', 'staff', 'teachers', 'classes', 'subjects',
	'teacher_assignments', 'chapters', 'billing', 'payments',
	'academic_disciplines', 'placement_statuses', 'guardian_relationships', 'class_offerings',
] as const;

test('the selector exposes every supported import type exactly once', () => {
	expect(IMPORT_TYPE_DEFINITIONS.map(item => item.key).sort()).toEqual([...types].sort());
});

for (const type of types) {
	test(`${type} keeps its API identity and format-specific template names`, () => {
		const item = IMPORT_TYPE_DEFINITIONS.find(entry => entry.key === type)!;
		expect(item.key).toBe(type);
		expect(item.status).toBe('active');
		expect(item.csvFilename).toBe(`${type}-v2.csv`);
		expect(item.xlsxFilename).toBe(`${type}-v2.xlsx`);
		expect(item.xlsxSheetName).toBe(type);
		expect(item.permission).toBeTruthy();
		// Template columns and business validation remain authoritative API inputs.
		expect(item.columns).toEqual([]);
		expect(item.exampleRow).toEqual({});
	});
}
