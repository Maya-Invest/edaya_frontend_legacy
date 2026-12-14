import { resolve } from 'node:path';

/** Share the framework preload and rune compiler across all unit suites. */
export function unitInvocations(root: string): string[][] {
	const files = [...new Bun.Glob('tests/**/*.{test,spec}.{ts,js,tsx,jsx}').scanSync({ cwd: root })]
		.filter(file => !file.startsWith('tests/integration/')).sort();
	if (!files.length) throw new Error('No unit suites discovered');
	return [['test', ...files.map(file => './' + file)]];
}

if (import.meta.main) {
	const root = resolve(import.meta.dirname, '..');
	for (const args of unitInvocations(root)) {
		const child = Bun.spawn([process.execPath, ...args], {
			cwd: root, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit',
		});
		if (await child.exited !== 0) process.exitCode = 1;
	}
}
