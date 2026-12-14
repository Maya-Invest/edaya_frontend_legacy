import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import owners from '../tests/fixtures/frontend-owners.json';

/** Share the framework preload and rune compiler across all unit suites. */
export function unitInvocations(root: string): string[][] {
	const files = [...new Bun.Glob('tests/**/*.{test,spec}.{ts,js,tsx,jsx}').scanSync({ cwd: root })]
		.filter(file => !file.startsWith('tests/integration/')).sort();
	if (!files.length) throw new Error('No unit suites discovered');
	return [['test', ...files.map(file => './' + file)]];
}

/** Use Bun's per-test report so a skipped or renamed assertion cannot count as a pass. */
export function assertUnitOwners(report: string, required: Record<string, string>) {
	const cases = new Map<string, boolean>();
	// Bun 1.3 emits successful cases as empty elements, and skipped/failing cases
	// with children. Only accept a single case with at least one assertion.
	for (const [tag] of report.matchAll(/<testcase\s[^>]*>/g)) {
		const value = (attribute: string) => new RegExp('\\s' + attribute + '="([^"]*)"').exec(tag)?.[1] ?? '';
		const key = value('file') + '#' + value('name');
		cases.set(key, !cases.has(key) && tag.endsWith('/>') && Number(value('assertions')) > 0);
	}
	for (const [id, owner] of Object.entries(required)) {
		const escaped = owner.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
		if (!cases.get(escaped))
			throw new Error('Missing, duplicate or incomplete frontend unit evidence for ' + id + ' in ' + owner);
	}
}

if (import.meta.main) {
	const root = resolve(import.meta.dirname, '..');
	for (const args of unitInvocations(root)) {
		const dir = mkdtempSync(resolve(tmpdir(), 'edaya-webapp-unit-'));
		try {
			const report = resolve(dir, 'results.xml');
			const child = Bun.spawn([process.execPath, ...args, '--reporter=junit', '--reporter-outfile=' + report], {
				cwd: root, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit',
			});
			if (await child.exited !== 0) process.exitCode = 1;
			else assertUnitOwners(readFileSync(report, 'utf8'), owners);
		}
		finally {
			rmSync(dir, { recursive: true, force: true });
		}
	}
}
