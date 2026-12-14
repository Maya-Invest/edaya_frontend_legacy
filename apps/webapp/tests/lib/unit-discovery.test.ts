import { resolve } from 'node:path';
import { expect, test } from 'bun:test';
import { assertUnitOwners, unitInvocations } from '../../scripts/unit-tests';

test('every unit directory runs once, including tests/routes, without browser integration', () => {
	const root = resolve(import.meta.dirname, '../..');
	const calls = unitInvocations(root);
	expect(calls).toHaveLength(1);
	expect(calls[0]?.[0]).toBe('test');
	const files = calls.flatMap(call => call.slice(1));
	expect(files.every(file => file.startsWith('./tests/'))).toBe(true);
	expect(files.some(file => file.startsWith('./tests/routes/'))).toBe(true);
	expect(files.some(file => file.startsWith('./tests/unit/'))).toBe(true);
	expect(files.some(file => file.startsWith('./tests/lib/'))).toBe(true);
	expect(files.every(file => !file.startsWith('./tests/integration/'))).toBe(true);
	expect(new Set(files).size).toBe(files.length);
	for (const file of new Bun.Glob('tests/**/*.test.ts').scanSync({ cwd: root })) {
		if (!file.startsWith('tests/integration/'))
			expect(files).toContain(`./${file}`);
	}
});

test('only a single executed unit assertion can cover an assigned scenario', () => {
	const check = (report: string) => assertUnitOwners(report, { scenario: 'tests/unit/state.test.ts#restores' });
	const pass = '<testcase name="restores" file="tests/unit/state.test.ts" assertions="1" />';
	check(pass);
	const skipped = pass.replace('/>', '><skipped /></testcase>');
	const empty = pass.replace('"1"', '"0"');
	for (const invalid of ['', pass + pass, pass.replace('restores', 'other'), empty, skipped, pass + skipped, empty + pass])
		expect(() => check(invalid)).toThrow('scenario');
});
