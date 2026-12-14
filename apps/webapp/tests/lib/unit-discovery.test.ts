import { resolve } from 'node:path';
import { expect, test } from 'bun:test';
import { unitInvocations } from '../../scripts/unit-tests';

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
	for (const file of new Bun.Glob('tests/**/*.test.ts').scanSync({ cwd: root }))
		if (!file.startsWith('tests/integration/')) expect(files).toContain('./' + file);
});
