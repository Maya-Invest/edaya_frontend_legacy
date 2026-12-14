import { expect, test } from 'bun:test';
import { accountChapters } from '../integration/setup/chapters/accounts';
import type { SecondaryAccounts } from '../integration/support/api-provision';
import { assertCompleteResults, runScenarios } from '../integration/support/scenario-registry';

test('a failed teacher invitation leaves educator and messaging coverage runnable but fails qualification', async () => {
	const educator = { email: 'educator@edaya.test', password: '', entityId: 'staff' };
	const entities: { secondaryAccounts?: SecondaryAccounts } = { secondaryAccounts: { teacher: educator } };
	let created = false;
	const chapters = accountChapters(entities, {
		teacher: async () => { throw new Error('Teacher invitation rejected'); },
		educator: async () => educator,
		conversation: async () => { created = true; },
	});
	const definitions = [
		{ id: 'people', feature: 'setup' },
		...chapters.map(({ id, dependsOn }) => ({ id, dependsOn, feature: 'setup' })),
	];
	const results = await runScenarios(definitions, async ({ id }) => {
		if (id !== 'people') await chapters.find(chapter => chapter.id === id)!.run();
	});
	expect(results.map(row => row.status)).toEqual(['passed', 'failed', 'passed', 'passed']);
	expect(entities.secondaryAccounts).toEqual({ educator });
	expect(created).toBe(true);
	expect(() => assertCompleteResults(definitions, results)).toThrow();
});
