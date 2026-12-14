import type { ImportPort } from '../../src/routes/(app)/configuration/tools/application/imports';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { importService } from '../../src/routes/(app)/configuration/tools/application/imports';

const download = { fileName: 'students.csv', contentType: 'text/csv', base64: 'YQ==' };

function imports(methods: Partial<ImportPort>) {
	const port = fakePort<ImportPort>(methods);
	const saved: string[] = [];
	const service = importService(() => port, {
		encode: () => { throw new Error('Unexpected upload'); },
		download: file => saved.push(file.fileName),
		limitMessage: () => 'Too large',
	}, request => request());
	return { service, saved };
}

test('exports keep the academic year and cursor and number each downloaded page', async () => {
	const queries: unknown[] = [];
	const { service, saved } = imports({
		export: async (input) => {
			queries.push(input);
			return { ...download, nextCursor: input.after ? null : 'second' };
		},
	});
	await service.export('students', 'current-year', 'csv', () => true);
	const common = { type: 'students', format: 'csv', academicYearId: 'current-year', limit: 500 };
	expect(queries).toEqual([{ ...common, after: undefined }, { ...common, after: 'second' }]);
	expect(saved).toEqual(['students-1.csv', 'students-2.csv']);
});

test('a late export cannot download private records or request the next page after a scope change', async () => {
	const response = deferred<Awaited<ReturnType<ImportPort['export']>>>();
	let active = true;
	let calls = 0;
	const { service, saved } = imports({
		export: () => {
			calls++;
			return response.promise;
		},
	});
	const pending = service.export('staff', 'year', 'xlsx', () => active);
	active = false;
	response.resolve({ ...download, nextCursor: 'more' });
	await pending;
	expect(saved).toEqual([]);
	expect(calls).toBe(1);
});

test('a pending report from a closed batch cannot overwrite a new template download', async () => {
	const report = deferred<typeof download>();
	let active = true;
	const requests: unknown[] = [];
	const { service, saved } = imports({
		report(input) {
			requests.push(input);
			return report.promise;
		},
		async template(input) {
			requests.push(input);
			return download;
		},
	});
	const pending = service.report('batch', 'version', 'xlsx', () => active);
	active = false;
	await service.template('students', 'csv', () => true);
	report.resolve({ ...download, fileName: 'old.xlsx' });
	await pending;
	expect(requests).toEqual([{ batchId: 'batch', fileId: 'version', format: 'xlsx' }, { type: 'students', format: 'csv' }]);
	expect(saved).toEqual(['students.csv']);
});

for (const type of [
	'guardians',
	'staff',
	'teachers',
	'classes',
	'subjects',
	'teacher_assignments',
	'chapters',
	'billing',
	'payments',
] as const) {
	test(`submit ${type} import with a stable batch and file identity`, async () => {
		const calls: unknown[] = [];
		const port = fakePort<ImportPort>({
			submit: async (input) => {
				calls.push(input);
				throw new Error('rejected');
			},
		});
		const service = importService(() => port, {
			encode: bytes => Buffer.from(bytes).toString('base64'),
			download: () => {},
			limitMessage: () => 'too large',
		}, request => request());
		const file = { name: `${type}.csv`, size: 1, arrayBuffer: async () => new Uint8Array([97]).buffer };
		for (let attempt = 0; attempt < 2; attempt++)
			await expect(service.submit('batch', file, type, 'file', () => true)).rejects.toThrow('rejected');
		const request = { batchId: 'batch', fileId: 'file', type, fileName: file.name, base64: 'YQ==' };
		expect(calls).toEqual([request, request]);
		await expect(service.submit('batch', file, type, 'file', () => false)).rejects.toThrow('Import closed');
		expect(calls).toHaveLength(2);
	});
}
